import { Injectable } from '@nestjs/common';

export type LogEntry = {
  id: number;
  ts: number;
  level: 'log' | 'warn' | 'error' | 'debug' | 'verbose';
  context: string;
  message: string;
};

/**
 * 메모리 ring buffer — 최근 N개 로그 유지.
 * SUPER 전용 실시간 로그 뷰어에 사용.
 */
@Injectable()
export class LogBufferService {
  private buffer: LogEntry[] = [];
  private seq = 0;
  private readonly MAX = 1000;

  push(level: LogEntry['level'], context: string, message: string) {
    this.seq += 1;
    this.buffer.push({ id: this.seq, ts: Date.now(), level, context, message });
    if (this.buffer.length > this.MAX) this.buffer.shift();
  }

  recent(limit = 200, afterId?: number): LogEntry[] {
    let arr = this.buffer;
    if (afterId !== undefined) arr = arr.filter((e) => e.id > afterId);
    return arr.slice(-limit);
  }

  clear() {
    this.buffer = [];
  }
}
