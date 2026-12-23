import { NextResponse } from 'next/server';

export const runtime = 'nodejs';

export async function POST() {
  return NextResponse.json(
    { valid: false, discountAmount: 0, error: 'Promotional vouchers are not currently active.' },
    { status: 400 }
  );
}
