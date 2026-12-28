# Rewire

**Give an AI a stroke, test how its language comes back, and practice with someone who has aphasia.**

Live site: add your GitHub Pages link here.

About 2 million people in the US live with aphasia, the loss of language, and stroke is the leading cause ([NIDCD](https://www.nidcd.nih.gov/health/aphasia)). People can't be given the same stroke twice to compare treatments. An AI can. Rewire uses language AIs as a safe stand-in for a damaged brain.

## What's in the site

| Page | What it does |
| --- | --- |
| Live lab | A small story-writing AI (TinyStories-3M) runs inside the page. Paint over its cells to damage them and watch its story fall apart live. Cells light up as they fire. |
| Therapy lab | Give GPT-2 a stroke, choose a therapy, and step through recovery. Every answer was recorded from a real run. |
| Findings | The experiments, with averages over 12 strokes and 95% error ranges. |
| Practice | A word exercise for someone with aphasia and a partner. Every word comes with something to talk about. |

## Main question: does starting therapy late make recovery harder?

We gave GPT-2 the same 12 strokes several times and changed only when therapy happened. While it waits, the AI keeps learning from everyday children's stories without any word practice. Scores are averages over 12 strokes, with 95% error ranges.

| Plan | New words sorted right | Next word guessed right in stories |
| --- | --- | --- |
| Right after the stroke | 38% (±3) | 12% (±1) |
| Waiting only | 30% (±7) | 41% (±<1) |
| Drills only | 61% (±3) | 7% (±2) |
| Early therapy | 60% (±4) | 41% (±<1) |
| Late therapy | 65% (±1) | 38% (±1) |
| Mixed | 65% (±2) | 40% (±<1) |

- **It was not too late.** The AI slipped on words while it waited, but late therapy still brought them back.
- **Drills alone were not enough.** They fixed the word test but never brought back ordinary sentences. With the stroke in the first six layers, they made sentences worse: "first I take a fruit fruit fruit fruit".
- **Mixing practice into everyday language** came within a point of the best plan on both tests. The gaps between the last three plans are small.

**Same test, stroke in a different place.** I repeated the timing test with the stroke in GPT-2's last six layers instead of its first six, over 6 strokes (`python experiment.py timing-late`, results in `timing_late.jsonl`). Late therapy was again not worse, and mixed practice again tied for the best scores. But drills alone did not break sentences here; they just failed to bring them back. So the "drills wreck sentences" result depends on where the damage is.

This is not a reason to delay care. An AI does not heal like a brain. In a [review of almost 6,000 people](https://evidence.nihr.ac.uk/?p=59653), therapy within a month of stroke was linked to the biggest gains, and people still improved more than six months later.

## Second question: common or unusual words?

In a [study of four patients](https://pmc.ncbi.nlm.nih.gov/articles/PMC1995232), practicing unusual examples such as penguin also helped with common ones such as robin. In GPT-2 it made no difference.

| Therapy | New words sorted right after 30 rounds |
| --- | --- |
| Before therapy | 38% (±3) |
| Fake therapy | 23% (±6) |
| Common words | 61% (±3) |
| Unusual words | 61% (±4) |
| Mix of both | 62% (±3) |

Fake therapy uses the same words with scrambled answers. It made the AI worse, which shows the recovery is real relearning.

## Which layers matter most?

In the live AI, losing half the cells of layer 1 dropped the next-word score from 57% to 21%. Losing half of any later layer left it between 32% and 41%. Run `node brain-map.js` to repeat this.

## How it works

1. **Stroke:** a random share of an AI's cells is set to zero and kept at zero.
2. **Word test:** GPT-2 sorts words into ten categories ("A robin is a type of ..."). Test words are never practiced.
3. **Sentence test:** how often the AI guesses the next word in children's stories it hasn't seen.
4. **Therapy:** training on practice words, with dead cells kept dead.
5. **Fair comparison:** every plan starts from exactly the same damage.

## Limits

These are small AIs, not brains. The word lists were chosen by hand. "Waiting" means the AI kept learning from everyday stories, which is only a loose stand-in for life after a stroke. The practice tool has not been tested with patients. These results raise questions worth testing in people; they are not medical advice.

## Files

| File | What it is |
| --- | --- |
| `index.html`, `app.js` | The website |
| `brain.js` | The live AI, written from scratch in JavaScript. It matches the original model word for word. |
| `model.bin`, `model.json` | The live AI's weights, shrunk to 5 MB |
| `data.js` | Results the site shows, built from the files below |
| `experiment.py` | All GPT-2 experiments, and the step that builds `data.js` |
| `export_model.py` | Shrinks TinyStories-3M into `model.bin` and `model.json` |
| `brain-map.js` | Measures which layers of the live AI matter most, into `livemap.json` |
| `*.jsonl`, `*_text.json`, `livemap.json` | Raw results and the words shown with them |

## Run it yourself

The site must be opened from a web address. Opening `index.html` straight from your computer won't start the live AI. To try it on your computer, run `python -m http.server` in this folder and open http://localhost:8000.

To repeat the experiments (several hours on a laptop):

    pip install torch transformers
    python experiment.py study
    python experiment.py record
    python experiment.py timing
    python experiment.py timing-late
    python experiment.py voices
    python experiment.py build

`timing`, `timing-late`, `voices` and `export_model.py` need `stories.txt`: download `TinyStories-valid.txt` from the [TinyStories dataset](https://huggingface.co/datasets/roneneldan/TinyStories) and save it under that name.

## Credits

- Built with help from Claude (Anthropic), which wrote much of the code and helped with research, design and writing.
- GPT-2 by OpenAI. TinyStories-3M and the TinyStories dataset by Ronen Eldan and Yuanzhi Li (dataset license CDLA-Sharing-1.0).
- PyTorch and Hugging Face Transformers. Figtree font from Google Fonts.
- Partner tips: [US National Institute on Deafness and Other Communication Disorders](https://www.nidcd.nih.gov/health/aphasia).
- Earlier AI damage work: [Artificial Aphasias in Lesioned Language Models](https://arxiv.org/abs/2605.16222) and [Bridging Brains and Models](https://arxiv.org/abs/2508.04749).
