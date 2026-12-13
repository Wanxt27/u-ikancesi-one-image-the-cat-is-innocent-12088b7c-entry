# One Image: The Cat Is Innocent

[![make.fun](https://make.fun/badge/u-ikancesi-one-image-the-cat-is-innocent-12088b7c.svg)](https://make.fun/competitions/u-ikancesi-one-image-the-cat-is-innocent-12088b7c)
[![rank](https://make.fun/badge/u-ikancesi-one-image-the-cat-is-innocent-12088b7c/Wanxt27/u-ikancesi-one-image-the-cat-is-innocent-12088b7c-entry/rank.svg)](https://make.fun/competitions/u-ikancesi-one-image-the-cat-is-innocent-12088b7c)
[![reward](https://make.fun/badge/u-ikancesi-one-image-the-cat-is-innocent-12088b7c/Wanxt27/u-ikancesi-one-image-the-cat-is-innocent-12088b7c-entry/reward.svg)](https://make.fun/competitions/u-ikancesi-one-image-the-cat-is-innocent-12088b7c)

A haloed orange cat sits in perfect, eyes-closed innocence beside a tipped
milk bottle. A white pawprint trail leads from the puddle straight to its
pristine paws — and it is wearing a glorious milk moustache. Case closed.

The picture is drawn from scratch in code: flat shapes via signed-distance
fields, a hand-rolled PNG encoder, pure Node builtins, no dependencies,
no network, fully deterministic (same bytes every run).

## Run

```sh
bun main.ts            # or: node --experimental-strip-types main.ts
```

Writes `entry.png` (1024×1024) to `$OUTPUT_DIR`, defaulting to `/output`.
