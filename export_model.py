"""Shrink TinyStories-3M for the browser: keep the words that appear in the stories,
store the weights as 16-bit numbers, and write model.bin and model.json for brain.js.

  pip install torch transformers
  python export_model.py          (needs stories.txt, see README)
"""
import collections, json
import numpy as np
from transformers import AutoModelForCausalLM, AutoTokenizer

tok = AutoTokenizer.from_pretrained('gpt2')                     # TinyStories uses GPT-2's word pieces
model = AutoModelForCausalLM.from_pretrained('roneneldan/TinyStories-3M').eval()

PROMPTS = [
    'Once upon a time, a little girl named Lily went to the park. She',
    'Tom was very hungry. He went to the kitchen and',
    'Ben and Mia found a big box in the garden. Inside the box',
    'One day, a small dog named Max lost his ball. He',
    'The sun was shining, so Sara and her mom went to the beach. They',
]
TESTS = [                                                       # the live lab's score uses these
    'The cat sat on the mat and looked at the bird in the tree. The bird sang a happy song.',
    'Lily wanted to bake a cake for her mom. She got eggs, milk and flour from the kitchen.',
    'Tim fell down and hurt his knee. His friend Sam helped him get up and gave him a hug.',
    'It was a cold day, so Anna put on her hat and her warm red coat before she went outside.',
]

text = open('stories.txt', encoding='utf-8').read().replace('<|endoftext|>', '\n')
counts = collections.Counter(tok(text[:8_000_000]).input_ids)
needed = {i for t in PROMPTS + TESTS for i in tok(t).input_ids}
keep = sorted({i for i, n in counts.items() if n >= 3} | needed | {tok.eos_token_id})
new_id = {old: i for i, old in enumerate(keep)}

weights = {k: v.float().numpy() for k, v in model.state_dict().items()}
parts, tensors = [], []


def add(name, array):
    array = np.ascontiguousarray(array, dtype=np.float32)
    parts.append(array.astype(np.float16).tobytes())
    tensors.append([name, list(array.shape)])


add('wte', weights['transformer.wte.weight'][keep])
add('wpe', weights['transformer.wpe.weight'][:256])
for layer in range(8):
    for key in ['ln_1.weight', 'ln_1.bias', 'attn.attention.q_proj.weight', 'attn.attention.k_proj.weight',
                'attn.attention.v_proj.weight', 'attn.attention.out_proj.weight', 'attn.attention.out_proj.bias',
                'ln_2.weight', 'ln_2.bias', 'mlp.c_fc.weight', 'mlp.c_fc.bias', 'mlp.c_proj.weight', 'mlp.c_proj.bias']:
        add(f'{layer}.{key}', weights[f'transformer.h.{layer}.{key}'])
add('ln_f.weight', weights['transformer.ln_f.weight'])
add('ln_f.bias', weights['transformer.ln_f.bias'])

open('model.bin', 'wb').write(b''.join(parts))
encode = lambda s: [new_id[i] for i in tok(s).input_ids]
json.dump({'hidden': 128, 'layers': 8, 'heads': 16, 'ffn': 512, 'vocab': len(keep), 'tensors': tensors,
           'words': [tok.decode([i]) for i in keep], 'eos': new_id[tok.eos_token_id],
           'prompts': [{'text': p, 'ids': encode(p)} for p in PROMPTS], 'evals': [encode(t) for t in TESTS]},
          open('model.json', 'w'), separators=(',', ':'))
print('kept', len(keep), 'word pieces')
