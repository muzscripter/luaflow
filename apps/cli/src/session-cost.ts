/** What this chat session has used so far, for /cost and the spinner line. */
export class SessionCost {
  replies = 0;
  tokens = 0;
  credits = 0;
  ms = 0;
  counted = true;
  private readonly started = Date.now();

  add(run: { tokens: number; creditsUsed: number | null; ms: number; counted: boolean }): void {
    this.replies += 1;
    this.tokens += run.tokens;
    this.credits += run.creditsUsed ?? 0;
    this.ms += run.ms;
    if (!run.counted) this.counted = false;
  }

  lines(now = Date.now()): string[] {
    const n = (value: number) => value.toLocaleString('en-US');
    const minutes = Math.max(1, Math.round((now - this.started) / 60_000));
    return [
      `This session: ${n(this.replies)} ${this.replies === 1 ? 'reply' : 'replies'} · ${n(this.tokens)} tokens · ${
        this.counted
          ? `${n(this.credits)} ${this.credits === 1 ? 'credit' : 'credits'} used`
          : 'not counted (staff)'
      }`,
      `Working ${Math.round(this.ms / 1000)}s of ${minutes} min open`,
    ];
  }
}
