import { ConsoleLogger, LogLevel } from '@nestjs/common';
import type { LogBufferService } from './log-buffer.service';

/**
 * Nest ConsoleLogger를 확장해 ring buffer에도 함께 기록.
 * stdout 출력은 그대로 유지하고 SUPER 뷰어용 버퍼에도 push.
 */
export class BufferLogger extends ConsoleLogger {
  private buffer: LogBufferService | null = null;

  bind(buffer: LogBufferService) {
    this.buffer = buffer;
  }

  private store(level: 'log' | 'warn' | 'error' | 'debug' | 'verbose', message: unknown, context?: string) {
    if (!this.buffer) return;
    const ctx = context ?? this.context ?? '-';
    const msg = typeof message === 'string' ? message : JSON.stringify(message);
    this.buffer.push(level, ctx, msg);
  }

  log(message: unknown, context?: string): void {
    super.log(message as any, context as any);
    this.store('log', message, context);
  }
  warn(message: unknown, context?: string): void {
    super.warn(message as any, context as any);
    this.store('warn', message, context);
  }
  error(message: unknown, stackOrContext?: string, context?: string): void {
    super.error(message as any, stackOrContext as any, context as any);
    this.store('error', message, context ?? stackOrContext);
  }
  debug(message: unknown, context?: string): void {
    super.debug?.(message as any, context as any);
    this.store('debug', message, context);
  }
  verbose(message: unknown, context?: string): void {
    super.verbose?.(message as any, context as any);
    this.store('verbose', message, context);
  }

  setLogLevels(levels: LogLevel[]) {
    super.setLogLevels?.(levels);
  }
}
