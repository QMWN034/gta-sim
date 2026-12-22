import { NextResponse } from 'next/server';
import { ElevenLabsClient } from '@elevenlabs/elevenlabs-js';

const audioCache = new Map<string, ArrayBuffer>();

export async function POST(req: Request) {
  if (!process.env.ELEVENLABS_API_KEY) {
    return NextResponse.json({ fallback: true }, { status: 200 });
  }

  try {
    const { text, voiceId } = (await req.json()) as { text?: string; voiceId?: string };
    const resolvedVoiceId = voiceId || "pNInz6obpgDQGcFmaJgB";
    if (!text || !resolvedVoiceId) {
      return NextResponse.json({ error: 'Missing text or voiceId' }, { status: 400 });
    }

    const cacheKey = `${resolvedVoiceId}:${text}`;
    const cached = audioCache.get(cacheKey);
    if (cached) {
      return new Response(cached, {
        status: 200,
        headers: { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'public, max-age=86400' },
      });
    }

    const client = new ElevenLabsClient({ apiKey: process.env.ELEVENLABS_API_KEY });
    const stream = await client.textToSpeech.convert(resolvedVoiceId, {
      text,
      modelId: 'eleven_turbo_v2_5',
      outputFormat: 'mp3_44100_128',
      voiceSettings: {
        stability: 0.35,
        similarityBoost: 0.85,
        style: 0.55,
        useSpeakerBoost: true,
      },
    });

    const buf = await new Response(stream).arrayBuffer();
    if (audioCache.size < 120) audioCache.set(cacheKey, buf);

    return new Response(buf, {
      status: 200,
      headers: { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'public, max-age=86400' },
    });
  } catch {
    return NextResponse.json({ fallback: true }, { status: 200 });
  }
}
