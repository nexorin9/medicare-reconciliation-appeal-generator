/**
 * 性能计时模块
 * 用于记录各阶段处理耗时，优化大数据量处理性能
 */

export interface PerformanceMetric {
  name: string;
  startTime: number;
  endTime?: number;
  duration?: number;
}

export interface PerformanceTimer {
  start(name: string): void;
  end(name: string): number | undefined;
  getDuration(name: string): number | undefined;
  getAllDurations(): Map<string, number>;
  logSummary(): void;
  getTotalDuration(): number;
}

/**
 * 创建性能计时器
 */
export function createPerformanceTimer(): PerformanceTimer {
  const metrics = new Map<string, PerformanceMetric>();

  return {
    start(name: string): void {
      metrics.set(name, {
        name,
        startTime: performance.now()
      });
    },

    end(name: string): number | undefined {
      const metric = metrics.get(name);
      if (!metric) {
        return undefined;
      }
      metric.endTime = performance.now();
      metric.duration = metric.endTime - metric.startTime;
      return metric.duration;
    },

    getDuration(name: string): number | undefined {
      const metric = metrics.get(name);
      return metric?.duration;
    },

    getAllDurations(): Map<string, number> {
      const durations = new Map<string, number>();
      for (const [name, metric] of metrics.entries()) {
        if (metric.duration !== undefined) {
          durations.set(name, metric.duration);
        }
      }
      return durations;
    },

    getTotalDuration(): number {
      let total = 0;
      for (const metric of metrics.values()) {
        if (metric.duration !== undefined) {
          total += metric.duration;
        }
      }
      return total;
    },

    logSummary(): void {
      console.log('\n=== 性能耗时摘要 ===');
      const durations = this.getAllDurations();
      const sorted = Array.from(durations.entries())
        .sort((a, b) => b[1] - a[1]);

      for (const [name, duration] of sorted) {
        const formattedName = name.replace(/_/g, ' ');
        console.log(`  ${formattedName.padEnd(30)}: ${duration.toFixed(2)} ms`);
      }
      console.log(`  ${'总耗时'.padEnd(30)}: ${this.getTotalDuration().toFixed(2)} ms`);
      console.log('====================\n');
    }
  };
}

/**
 * 格式化耗时为友好字符串
 */
export function formatDuration(ms: number): string {
  if (ms < 1000) {
    return `${ms.toFixed(2)} ms`;
  } else if (ms < 60000) {
    return `${(ms / 1000).toFixed(2)} s`;
  } else {
    const minutes = Math.floor(ms / 60000);
    const seconds = ((ms % 60000) / 1000).toFixed(2);
    return `${minutes}m ${seconds}s`;
  }
}

/**
 * 检查性能是否达标
 * 大批量数据处理应在10秒内完成
 */
export function checkPerformanceTarget(durationMs: number, targetMs: number = 10000): {
  passed: boolean;
  message: string;
} {
  const passed = durationMs < targetMs;
  const message = passed
    ? `性能达标！耗时 ${formatDuration(durationMs)} < 目标 ${formatDuration(targetMs)}`
    : `性能未达标！耗时 ${formatDuration(durationMs)} > 目标 ${formatDuration(targetMs)}`;

  return { passed, message };
}
