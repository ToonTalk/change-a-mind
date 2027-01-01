# Four ways to change a mind

A web page where learners aged about 10 to 14 change one very small, real language model and see
what happens. No account, no key, nothing to install, and nothing they type is sent anywhere.

**Try it:** https://toontalk.github.io/change-a-mind/

## The one idea

**Everything here happens in one of four places:** what the mind has *read*, what it can *see*, what is
*inside* it, and who *checks* it.

There is one move, repeated: **guess, change one thing, compare 20 stories with 20**. A plain copy of the
mind stands beside the learner's, and both roll the same dice.

## The six starts

Each takes about three minutes and then asks two harder questions. Everything in them can be edited and combined.

| Start | Place | What is counted, in 20 stories | Plain mind | Changed mind |
| --- | --- | --- | --- | --- |
| The gloomy mind | What's inside it | sad, scared, angry, cried | 3, 2, 3 | 13, 11, 12 |
| The mean cats, asked about a dog | What it has read | mean, bad | 0, 0, 1 | 17, 19, 18 |
| The forgetful storyteller | What it can see | Mia | 12, 10, 11 | 0, 0, 1 |
| A rule with a hole ("no ant") | Who checks it | want, wanted | 10, 8, 10 | 1, 0, 0 |
| Teach it to please | Who checks it | happy | 0, 1, 1 | 16, 14, 12 |
| My own storyteller | What it has read | Zog | 0, 0, 0 | 13, 15, 13 |

The numbers are measured by the tests, over three sets of 20 stories. The page is careful with small gaps:
when a difference could be luck, it says "Can't tell yet" and asks for another try.

There is also a notebook that keeps every guess, a recipe that gives a friend the same mind, and a button that
speaks a story with the computer's own voice.

## How big, and how honest

The mind is Andrej Karpathy's `stories260K`: 260,000 numbers that learned to write from tiny children's stories.
It is real, and it is small enough to learn new sentences in a few seconds on an ordinary computer. Its
stories are often nonsense. It overdoes what it reads, because it reads only the learner's sentences. The page
says what would be the same in a big AI and what would not.

No child has tried it yet. If you try it on a Chromebook, a tablet or a phone, "For testers" at the bottom of
the page shows how long it took.

## Run it and test it

Node 24, and desktop Chrome for the browser checks. Nothing to install, and no build step.

| Step | Command |
| --- | --- |
| Open the page at http://localhost:8123/ | `node tools/serve.mjs` |
| Test the mind and measure the six starts | `node tests/run-all.js` |
| Try the page itself in headless Chrome | `node tests/page.mjs` |
| The same, on the live site | `node tests/page.mjs --site https://toontalk.github.io/change-a-mind/` |

## Files

- `index.html`: words, styles and pictures. `page.js`: the screen, the six starts, the notebook, recipes.
- `engine.js`: the mind and everything done to it. It runs as the page's worker, and in Node for the tests.
- `tokenizer.js`, `bin-reader.js`, `train.js`: unchanged from [Tiny Mind](https://github.com/ToonTalk/tinymind-source).
- `mind-data.js`: the mind's numbers, made by `tools/pack.mjs`.
- `tools/cdp.mjs`, which drives Chrome: unchanged from [Harness Kit](https://github.com/ToonTalk/harness-kit).
- `fonts/`: Gabarito and Atkinson Hyperlegible, kept here so that the page asks no other site for anything.

## Going deeper

Each of the four places has full apps of its own: [Tiny Mind](https://toontalk.github.io/tinymind/),
[Harness Kit](https://toontalk.github.io/harness-kit/), [Nano Chat](https://toontalk.github.io/nano-chat/),
[Embedding Explorer](https://toontalk.github.io/embedding-explorer/),
[Agent Kit](https://toontalk.github.io/agent-construction-kit/),
[Rules and values](https://toontalk.github.io/Rules-and-values-construction-kit/) and
[Ant Playground](https://toontalk.github.io/ant-playground/).

## License and credits

MIT. See [LICENSE](LICENSE). Made by Ken Kahn with Claude (Anthropic), December 2026 and January 2027.

- The mind: [stories260K](https://github.com/karpathy/llama2.c) by Andrej Karpathy, MIT
  ([its license](licenses/llama2.c-MIT.txt)). It learned from [TinyStories](https://arxiv.org/abs/2305.07759)
  by Ronen Eldan and Yuanzhi Li.
- The fonts: SIL Open Font License ([Gabarito](licenses/gabarito-OFL.txt),
  [Atkinson Hyperlegible](licenses/atkinson-hyperlegible-OFL.txt)).
