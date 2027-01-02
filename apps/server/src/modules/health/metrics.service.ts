import { Injectable } from '@nestjs/common';

interface RequestMetricBucket {
  count: number;
  errorCount: number;
  totalDurationMs: number;
}

@Injectable()
export class MetricsService {
  private readonly startedAt = Date.now();
  private totalRequests = 0;
  private totalErrors = 0;
  private readonly routeBuckets = new Map<string, RequestMetricBucket>();

  recordRequest(routeKey: string, statusCode: number, durationMs: number): void {
    this.totalRequests += 1;
    if (statusCode >= 500) {
      this.totalErrors += 1;
    }
    const existing = this.routeBuckets.get(routeKey) ?? {
      count: 0,
      errorCount: 0,
      totalDurationMs: 0,
    };
    existing.count += 1;
    if (statusCode >= 500) {
      existing.errorCount += 1;
    }
    existing.totalDurationMs += durationMs;
    this.routeBuckets.set(routeKey, existing);
  }

  renderPrometheusText(): string {
    const uptimeSeconds = Math.floor((Date.now() - this.startedAt) / 1000);
    const mem = process.memoryUsage();
    const lines: string[] = [
      '# HELP ad_server_uptime_seconds Server process uptime in seconds',
      '# TYPE ad_server_uptime_seconds gauge',
      `ad_server_uptime_seconds ${uptimeSeconds}`,
      '# HELP ad_server_memory_rss_bytes Resident set size in bytes',
      '# TYPE ad_server_memory_rss_bytes gauge',
      `ad_server_memory_rss_bytes ${mem.rss}`,
      '# HELP ad_server_http_requests_total Total HTTP requests handled',
      '# TYPE ad_server_http_requests_total counter',
      `ad_server_http_requests_total ${this.totalRequests}`,
      '# HELP ad_server_http_errors_total Total HTTP 5xx errors',
      '# TYPE ad_server_http_errors_total counter',
      `ad_server_http_errors_total ${this.totalErrors}`,
    ];

    for (const [route, bucket] of this.routeBuckets.entries()) {
      const safeRoute = route.replace(/"/g, '\\"');
      const avgMs = bucket.count > 0 ? (bucket.totalDurationMs / bucket.count).toFixed(2) : '0';
      lines.push(`ad_server_route_requests_total{route="${safeRoute}"} ${bucket.count}`);
      lines.push(`ad_server_route_avg_duration_ms{route="${safeRoute}"} ${avgMs}`);
    }

    return `${lines.join('\n')}\n`;
  }
}
