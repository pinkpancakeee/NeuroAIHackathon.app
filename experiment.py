"""AI stroke lab: damage GPT-2, give it word therapy, measure recovery.

  python experiment.py study     run the therapy comparison (12 strokes)  -> study.jsonl
  python experiment.py timing    early or late therapy (needs stories.txt) -> timing.jsonl
  python experiment.py timing-late  same, with the stroke in the last six layers -> timing_late.jsonl
  python experiment.py voices    record speech after each timing plan      -> voices.jsonl
  python experiment.py record    record the answers shown in the demo     -> strokes.jsonl
  python experiment.py build     turn both files into data.js for index.html

The long modes can be split over processes: python experiment.py study 0 4  (part 0 of 4)
"""
import glob, json, os, random, sys
import torch
from transformers import GPT2LMHeadModel, GPT2TokenizerFast

# Ten categories, each with ten common and ten unusual examples. Chosen by hand.
WORDS = {
    'bird': ('robin sparrow bluebird canary dove finch blackbird swallow crow parrot',
             'ostrich penguin emu turkey chicken duck pelican flamingo peacock vulture'),
    'fruit': ('apple orange banana peach pear grape strawberry plum cherry apricot',
              'olive avocado coconut fig date pomegranate papaya persimmon guava cranberry'),
    'vegetable': ('carrot broccoli spinach cauliflower cabbage lettuce celery asparagus pea cucumber',
                  'garlic pumpkin rhubarb seaweed parsley mushroom artichoke yam leek radish'),
    'furniture': ('chair sofa table couch desk bed dresser armchair bookcase loveseat',
                  'rug lamp stool mirror piano ottoman cradle clock footstool hammock'),
    'vehicle': ('car truck bus van taxi motorcycle jeep ambulance pickup limousine',
                'sled elevator skateboard wheelchair raft tractor canoe blimp rickshaw scooter'),
    'weapon': ('gun knife sword pistol rifle dagger bomb grenade revolver spear',
               'whip slingshot poison brick club boomerang tank catapult net torch'),
    'tool': ('hammer saw screwdriver wrench drill pliers chisel axe file sander',
             'ladder anvil crane scissors ruler broom toothpick crowbar tweezers rake'),
    'sport': ('football baseball basketball soccer tennis hockey swimming golf volleyball rugby',
              'chess fishing darts bowling archery curling hunting croquet sailing billiards'),
    'fish': ('trout salmon bass tuna cod herring perch carp mackerel catfish',
             'eel shark seahorse stingray flounder swordfish piranha barracuda anchovy sturgeon'),
    'insect': ('fly ant mosquito beetle bee wasp cockroach grasshopper cricket hornet',
               'butterfly louse termite moth flea dragonfly ladybug mantis earwig caterpillar'),
}
CATEGORIES = list(WORDS)
CHECKPOINTS = (0, 5, 10, 20, 30)          # therapy rounds at which we test the AI
LEARNING_RATE, BATCH = 3e-5, 16
PROMPTS = [
    'Interviewer: Tell me how you make a peanut butter sandwich.\nPatient: Well, first I take',
    'Interviewer: What did you do this morning?\nPatient: This morning I',
]

tok = GPT2TokenizerFast.from_pretrained('gpt2')
tok.pad_token, tok.padding_side = tok.eos_token, 'left'
CAT_IDS = torch.tensor([tok(' ' + c).input_ids[0] for c in CATEGORIES])


def new_patient():
    return GPT2LMHeadModel.from_pretrained('gpt2').eval()


def split_words(seed):
    """Half of each word list is for practice, the other half is only ever tested."""
    rng = random.Random(seed)
    out = {k: [] for k in ('common_practice', 'common_new', 'unusual_practice', 'unusual_new')}
    for i, cat in enumerate(CATEGORIES):
        for kind, text in zip(('common', 'unusual'), WORDS[cat]):
            words = text.split()
            rng.shuffle(words)
            out[kind + '_practice'] += [(w, i) for w in words[:5]]
            out[kind + '_new'] += [(w, i) for w in words[5:]]
    return out


def last_logits(model, words):
    text = [f"{'An' if w[0] in 'aeiou' else 'A'} {w} is a type of" for w in words]
    b = tok(text, return_tensors='pt', padding=True)
    pos = (b.attention_mask.cumsum(1) - 1).clamp(min=0)
    return model(**b, position_ids=pos).logits[:, -1]


def answers(model, items):
    """Which of the ten categories the AI thinks each word belongs to."""
    with torch.no_grad():
        return last_logits(model, [w for w, _ in items])[:, CAT_IDS].argmax(1).tolist()


def accuracy(model, items):
    a = answers(model, items)
    return sum(x == k for x, (_, k) in zip(a, items)) / len(items)


def stroke(model, layers, parts, size, seed):
    """Set a random share of cells to zero. Returns masks that keep them dead."""
    gen, masks = torch.Generator().manual_seed(seed), []
    for n in layers:
        for part in parts:
            w = getattr(model.transformer.h[n], part).c_proj.weight
            alive = (torch.rand(w.shape[0], generator=gen) > size).float()[:, None]
            w.data *= alive
            masks.append((w, alive))
    return masks


def therapy(model, masks, practice, seed, test):
    """Practice in short rounds, testing at each checkpoint. Dead cells stay dead."""
    rng, results = random.Random(seed), []
    opt = torch.optim.AdamW(model.parameters(), LEARNING_RATE, weight_decay=0)
    for i in range(CHECKPOINTS[-1] + 1):
        if i in CHECKPOINTS:
            results.append(test(model))
        if i == CHECKPOINTS[-1]:
            return results
        batch = rng.sample(practice, BATCH)
        target = CAT_IDS[[k for _, k in batch]]
        loss = torch.nn.functional.cross_entropy(last_logits(model, [w for w, _ in batch]), target)
        opt.zero_grad()
        loss.backward()
        opt.step()
        for w, alive in masks:
            w.data *= alive


def sham(practice, seed):
    """Fake therapy: the same words and answers, but paired up wrongly at random."""
    labels = [k for _, k in practice]
    random.Random(seed).shuffle(labels)
    return [(w, k) for (w, _), k in zip(practice, labels)]


def study(part, parts):
    for seed in range(12):
        if seed % parts != part:
            continue
        s = split_words(seed)
        c, u = s['common_practice'], s['unusual_practice']
        plans = {'common': c, 'unusual': u, 'mixed': c[::2] + u[1::2], 'fake': sham(c, seed)}
        for name, practice in plans.items():
            model = new_patient()
            masks = stroke(model, range(6), ('mlp', 'attn'), 0.4, seed)
            test = lambda m: [accuracy(m, s['common_new']), accuracy(m, s['unusual_new'])]
            yield {'seed': seed, 'therapy': name, 'results': therapy(model, masks, practice, seed, test)}


RUDE = ('shit', 'fuck', 'bitch', 'sex', 'cock', 'pussy', 'ass ', 'damn', 'penis', 'suicide', 'kill')


def load_stories():
    """Everyday language: 32-token pieces of children's stories. The last 64 are only for testing."""
    text = open('stories.txt', encoding='utf-8').read()[:3_000_000].replace('<|endoftext|>', '')
    ids = tok(text).input_ids
    pieces = torch.tensor(ids[:len(ids) // 32 * 32]).view(-1, 32)
    return pieces[:-64], pieces[-64:]


def next_word(model, pieces):
    """Share of next words (tokens) the AI guesses right in stories it has not seen."""
    with torch.no_grad():
        guess = model(pieces).logits[:, :-1].argmax(-1)
    return (guess == pieces[:, 1:]).float().mean().item()


def live(model, masks, stories, start, stop, seed):
    """Everyday life without therapy: the damaged AI keeps learning from ordinary stories."""
    opt = torch.optim.AdamW(model.parameters(), LEARNING_RATE, weight_decay=0)
    for i in range(start, stop):
        gen = torch.Generator().manual_seed(seed * 100_000 + i)
        batch = stories[torch.randint(len(stories), (4,), generator=gen)]
        loss = model(batch, labels=batch).loss
        opt.zero_grad()
        loss.backward()
        opt.step()
        for w, alive in masks:
            w.data *= alive


WAITS = (0, 30, 120)                      # rounds of everyday life before therapy starts
AREA = range(6)                           # layers hit by the stroke; 'timing-late' uses range(6, 12)


def together(model, masks, stories, practice, seed):
    """Therapy spread through everyday life: one practice round after every fourth story round."""
    opt, rng = torch.optim.AdamW(model.parameters(), LEARNING_RATE, weight_decay=0), random.Random(seed)
    for i in range(WAITS[-1]):
        gen = torch.Generator().manual_seed(seed * 100_000 + i)
        batch = stories[torch.randint(len(stories), (4,), generator=gen)]
        losses = [lambda: model(batch, labels=batch).loss]
        if i % 4 == 3:
            words = rng.sample(practice, BATCH)
            target = CAT_IDS[[k for _, k in words]]
            losses.append(lambda: torch.nn.functional.cross_entropy(last_logits(model, [w for w, _ in words]), target))
        for loss in losses:
            opt.zero_grad()
            loss().backward()
            opt.step()
            for w, alive in masks:
                w.data *= alive


def timing(part, parts):
    """Same stroke, same therapy, same stories. Only the starting time of therapy changes."""
    stories, unseen = load_stories()
    for seed in range(part, 12, parts):
        s = split_words(seed)
        test = lambda m: [accuracy(m, s['common_new']), accuracy(m, s['unusual_new']), next_word(m, unseen)]
        for wait in WAITS:
            model = new_patient()
            masks = stroke(model, AREA, ('mlp', 'attn'), 0.4, seed)
            row = {'seed': seed, 'wait': wait, 'stroke': test(model)}
            live(model, masks, stories, 0, wait, seed)
            row['therapy'] = therapy(model, masks, s['common_practice'], seed, test)
            if wait == 0:                 # live on until it has had as many stories as the latest starter
                live(model, masks, stories, wait, WAITS[-1], seed)
            row['end'] = test(model)
            yield row
        model = new_patient()
        masks = stroke(model, AREA, ('mlp', 'attn'), 0.4, seed)
        row = {'seed': seed, 'wait': 'together', 'stroke': test(model)}
        together(model, masks, stories, s['common_practice'], seed)
        yield {**row, 'end': test(model)}


def speak(model):
    """One spoken sample per prompt. A sample with a rude word is drawn again."""
    out = []
    for p in PROMPTS:
        b = tok(p, return_tensors='pt')
        for seed in range(7, 27):
            torch.manual_seed(seed)
            with torch.no_grad():
                g = model.generate(**b, max_new_tokens=32, do_sample=True, top_p=.9, temperature=.7,
                                   pad_token_id=tok.eos_token_id)
            text = tok.decode(g[0][b.input_ids.shape[1]:])
            if not any(r in text.lower() for r in RUDE):
                break
        out.append(p.split('Patient: ')[1] + text)
    return out


def voices(part, parts):
    """One example stroke (number 0): how the AI talks after each plan."""
    stories, _ = load_stories()
    practice = split_words(0)['common_practice']
    for plan in ('drills', 'early', 'late', 'together', 'waiting', 'stroke')[part::parts]:
        model = new_patient()
        masks = stroke(model, range(6), ('mlp', 'attn'), 0.4, 0)
        if plan in ('late', 'waiting'):
            live(model, masks, stories, 0, WAITS[-1], 0)
        if plan in ('drills', 'early', 'late'):
            therapy(model, masks, practice, 0, lambda m: None)
        if plan == 'early':
            live(model, masks, stories, 0, WAITS[-1], 0)
        if plan == 'together':
            together(model, masks, stories, practice, 0)
        yield {'id': plan, 'talk': speak(model)}


def record(part, parts):
    s = split_words(100)
    show = [s[k][i * 5] for k in ('common_new', 'unusual_new') for i in range(10)]
    test = lambda m: {'c': accuracy(m, s['common_new']), 'u': accuracy(m, s['unusual_new']), 'a': answers(m, show)}
    if part == 0:
        m = new_patient()
        yield {'id': 'healthy', 'words': [w for w, _ in show], 'cats': CATEGORIES, 'talk': speak(m), **test(m)}
    plans = {'common': s['common_practice'], 'unusual': s['unusual_practice'], 'fake': sham(s['common_practice'], 100)}
    jobs = [(name, first, size) for name, first in (('early', 0), ('middle', 4), ('late', 8)) for size in (25, 40, 55)]
    jobs = [(j, *job, plan) for j, job in enumerate(jobs) for plan in plans]
    for name_seed, name, first, size, plan in jobs[part::parts]:
        m = new_patient()
        masks = stroke(m, range(first, first + 4), ('mlp', 'attn'), size / 100, name_seed)
        before = speak(m)
        steps = therapy(m, masks, plans[plan], name_seed, test)
        yield {'id': f'{name}-{size}', 'plan': plan, 'before': before, 'steps': steps, 'after': speak(m)}


def read(pattern):
    return [json.loads(line) for f in sorted(glob.glob(pattern)) for line in open(f)]


T95 = {2: 12.71, 3: 4.30, 4: 3.18, 5: 2.78, 6: 2.57, 7: 2.45, 8: 2.36, 9: 2.31, 10: 2.26, 11: 2.23, 12: 2.20}


def mean_ci(values):
    """Average and the half-width of its 95% confidence interval (t distribution)."""
    n = len(values)
    m = sum(values) / n
    if n < 2:
        return m, 0
    sd = (sum((v - m) ** 2 for v in values) / (n - 1)) ** 0.5
    return m, T95.get(n, 2.0) * sd / n ** 0.5


def timing_rows(runs, labels, quotes=False):
    """One row per plan: label, detail, words %, sentences %, quote, and the two error ranges."""
    late = WAITS[-1]
    spots = {'stroke': (0, 'stroke'), 'waiting': (late, 0), 'drills': (0, -1), 'early': (0, 'end'),
             'late': (late, 'end'), 'together': ('together', 'end')}
    seeds = {r['seed'] for r in runs if r['wait'] == 'together'}
    heard = {r['id']: r['talk'][0] for r in read('voices*.jsonl')} if quotes else {}
    out = []
    for key, label, detail in labels:
        wait, spot = spots[key]
        got = [r[spot] if isinstance(spot, str) else r['therapy'][spot]
               for r in runs if r['wait'] == wait and r['seed'] in seeds]
        words, wci = mean_ci([50 * (g[0] + g[1]) for g in got])
        sents, sci = mean_ci([100 * g[2] for g in got])
        out.append([label, detail, round(words), round(sents), heard.get(key, ''), round(wci), round(sci)])
    return out


def build():
    rows = {}
    for r in read('strokes*.jsonl'):
        if r['id'] == 'healthy':
            healthy = r
        else:
            row = rows.setdefault(r['id'], {'talk': r['before']})
            row[r['plan']] = {'steps': r['steps'], 'talk': r['after']}
    runs = read('study*.jsonl')
    text = json.load(open('study_text.json'))
    def pct(name, i, style):
        m, ci = mean_ci([50 * (r['results'][i][0] + r['results'][i][1]) for r in runs if r['therapy'] == name])
        return [round(m), style, round(ci)]
    text['rows'] = [['Before therapy', *pct('common', 0, '')], ['Fake therapy', *pct('fake', -1, '')],
                    ['Common words', *pct('common', -1, 'b')], ['Unusual words', *pct('unusual', -1, 'b')],
                    ['Mix of both', *pct('mixed', -1, 'b')]]
    when = json.load(open('timing_text.json'))
    labels = when.pop('labels')
    data = {'timing': {**when, 'rows': timing_rows(read('timing_[0-9]*.jsonl') or read('timing.jsonl'), labels, quotes=True)}}
    late = read('timing_late*.jsonl')
    if late and any(r['wait'] == 'together' for r in late):
        robust = json.load(open('timing_late_text.json'))
        robust['rows'] = timing_rows(late, labels)
        robust['text'] = robust['text'].replace('N_STROKES', str(len({r['seed'] for r in late if r['wait'] == 'together'})))
        data['robust'] = robust
    if os.path.exists('livemap.json'):
        data['livemap'] = json.load(open('livemap.json'))
    data.update({'healthy': healthy, 'strokes': rows, 'study': text})
    open('data.js', 'w').write('window.LAB=' + json.dumps(data, separators=(',', ':')) + ';\n')


if __name__ == '__main__':
    mode = sys.argv[1] if len(sys.argv) > 1 else ''
    part, parts = (int(sys.argv[2]), int(sys.argv[3])) if len(sys.argv) > 3 else (0, 1)
    if mode == 'build':
        build()
    elif mode == 'timing-late':
        AREA = range(6, 12)
        name = f'timing_late_{part}.jsonl' if parts > 1 else 'timing_late.jsonl'
        with open(name, 'w') as f:
            for row in timing(part, parts):
                f.write(json.dumps(row) + '\n')
                f.flush()
                print(row, flush=True)
    elif mode in ('study', 'record', 'timing', 'voices'):
        name = {'study': 'study', 'record': 'strokes', 'timing': 'timing', 'voices': 'voices'}[mode] + (f'_{part}' if parts > 1 else '') + '.jsonl'
        with open(name, 'w') as f:
            for row in {'study': study, 'record': record, 'timing': timing, 'voices': voices}[mode](part, parts):
                f.write(json.dumps(row) + '\n')
                f.flush()
                print(row.get('id') or row, flush=True)
    else:
        print(__doc__)
