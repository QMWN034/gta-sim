import { NextResponse } from 'next/server';
import { ElevenLabsClient } from '@elevenlabs/elevenlabs-js';

export type SfxKind = 'rev' | 'crash' | 'hit' | 'ttc_bell';

const PROMPTS: Record<SfxKind, { text: string; durationSeconds: number }> = {
  rev: {
    text: 'Sports coupe V6 twin-turbo engine aggressive throttle revving and exhaust crackle on city street',
    durationSeconds: 2.2,
  },
  crash: {
    text: 'Car fender bender metal crunch impact and tire screech on asphalt',
    durationSeconds: 1.8,
  },
  hit: {
    text: 'Heavy martial arts body punch and street fight thud impact',
    durationSeconds: 0.9,
  },
  ttc_bell: {
    text: 'Classic Toronto streetcar metallic warning gong bell ding twice',
    durationSeconds: 1.5,
  },
};

const sfxCache = new Map<SfxKind, ArrayBuffer>();

export async function POST(req: Request) {
  if (!process.env.ELEVENLABS_API_KEY) {
    return NextResponse.json({ fallback: true }, { status: 200 });
  }

  try {
    const { kind } = (await req.json()) as { kind?: SfxKind };
    if (!kind || !(kind in PROMPTS)) {
      return NextResponse.json({ error: 'Invalid sfx kind' }, { status: 400 });
    }

    const cached = sfxCache.get(kind);
    if (cached) {
      return new Response(cached, {
        status: 200,
        headers: { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'public, max-age=86400' },
      });
    }

    const spec = PROMPTS[kind];
    const client = new ElevenLabsClient({ apiKey: process.env.ELEVENLABS_API_KEY });
    const stream = await client.textToSoundEffects.convert({
      text: spec.text,
      durationSeconds: spec.durationSeconds,
      promptInfluence: 0.55,
    });

    const buf = await new Response(stream).arrayBuffer();
    sfxCache.set(kind, buf);

    return new Response(buf, {
      status: 200,
      headers: { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'public, max-age=86400' },
    });
  } catch {
    return NextResponse.json({ fallback: true }, { status: 200 });
  }
}
