---
title: Benchmarking Cantonese STT across five providers
date: 2026-05-14
summary: What happened when I ran the same forty minutes of Cantonese audio through Google, ElevenLabs, Whisper, faster-whisper and Tencent.
tags: [WHISPER, BENCHMARK, SPEECH AI]
project: Cantonese STT Benchmark
---

Cantonese is badly served by mainstream speech-to-text. Most providers train
predominantly on Mandarin and treat Cantonese as a dialect variant, which shows
up immediately in word error rate on conversational audio.

## Why Cantonese is hard

Tonal density, heavy code-switching with English, and very little clean training
data in the open. A model that scores well on read speech falls apart on two
people talking over each other in a kitchen.

## The five providers

I tested Google STT, ElevenLabs, OpenAI Whisper, faster-whisper, and Tencent
against the same forty minutes of audio.

> [!NOTE]
> faster-whisper and Whisper share the same weights — the gap between them is
> pure inference tuning, not model quality.

### Rate limits worth knowing

> [!WARNING]
> Tencent rate-limits aggressively above 20 concurrent requests. Batch accordingly
> or you will spend an afternoon debugging phantom failures.

## Method

Each clip ran through every provider with identical audio preprocessing.

```python
for provider in PROVIDERS:
    result = provider.transcribe(clip, language="yue")
    scores[provider.name].append(wer(result.text, clip.reference))
```

## Results

The spread was wider than expected, and the cheapest option was not the worst.

## What I would do differently

Collect more spontaneous conversational audio before trusting any of these numbers.
