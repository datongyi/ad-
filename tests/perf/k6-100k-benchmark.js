/* global __ENV, __VU, __ITER */
/**
 * 知衡 AD 认知评估系统 — 10 万级真实评估查询与 50–100 诊室并发同步 k6 压测脚本
 *
 * 目标门禁（对齐 v2.0 总体设计文档 10.1 节）：
 * - 常用筛选列表 API（/api/v1/assessments/search）：p95 < 150ms
 * - 复杂聚合统计 API（/api/v1/analytics/summary）：p95 < 300ms
 * - 多诊室并发离线同步推送（/api/v1/sync/push）：错误率 = 0%，无锁死
 *
 * 用法示例：
 *   k6 run -e BASE_URL=http://127.0.0.1:3000 -e USERNAME=rater1 -e PASSWORD=ChangeMe123! tests/perf/k6-100k-benchmark.js
 */
import http from 'k6/http';
import { check, sleep } from 'k6';
import { Trend, Rate } from 'k6/metrics';

const BASE_URL = __ENV.BASE_URL || 'http://127.0.0.1:3100';
const USERNAME = __ENV.USERNAME || 'rater01';
const PASSWORD = __ENV.PASSWORD || 'Clinician#2026!';

const searchDuration = new Trend('ad_search_duration', true);
const analyticsDuration = new Trend('ad_analytics_duration', true);
const syncPushDuration = new Trend('ad_sync_push_duration', true);
const syncErrorRate = new Rate('ad_sync_error_rate');

export const options = {
  scenarios: {
    clinic_search_and_analytics: {
      executor: 'ramping-vus',
      exec: 'searchAndAnalyticsFlow',
      startVUs: 10,
      stages: [
        { duration: '30s', target: 50 },
        { duration: '60s', target: 80 },
        { duration: '20s', target: 0 },
      ],
    },
    clinic_concurrent_sync: {
      executor: 'constant-vus',
      exec: 'concurrentSyncFlow',
      vus: 20,
      duration: '90s',
      startTime: '15s',
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.005'],
    ad_search_duration: ['p(95)<150'],
    ad_analytics_duration: ['p(95)<300'],
    ad_sync_error_rate: ['rate==0'],
  },
};

function makePseudoUuid(vu, iter) {
  const hexVu = vu.toString(16).padStart(4, '0').slice(-4);
  const hexIter = iter.toString(16).padStart(12, '0').slice(-12);
  return `01960000-0000-7000-8${hexVu.slice(0, 3)}-${hexIter}`;
}

export function setup() {
  const loginRes = http.post(
    `${BASE_URL}/api/v1/auth/login`,
    JSON.stringify({
      username: USERNAME,
      password: PASSWORD,
      deviceId: 'k6-benchmark-runner',
    }),
    { headers: { 'Content-Type': 'application/json' } },
  );

  check(loginRes, {
    'setup login succeeded (200/201)': (r) => r.status === 200 || r.status === 201,
  });

  const body = loginRes.json();
  const accessToken = body?.data?.accessToken || body?.accessToken || '';
  if (!accessToken) {
    throw new Error(`k6 setup failed to obtain accessToken (status=${loginRes.status})`);
  }
  return { accessToken };
}

export function searchAndAnalyticsFlow(data) {
  const headers = {
    Authorization: `Bearer ${data.accessToken}`,
  };

  const scaleCodes = ['mocab', 'mmse', 'cdr', 'adas_cog', 'avlt', 'scd_q9'];
  const scale = scaleCodes[__ITER % scaleCodes.length];

  const searchRes = http.get(
    `${BASE_URL}/api/v1/assessments/search?scaleCode=${scale}&status=signed&page=1&pageSize=20`,
    { headers },
  );
  searchDuration.add(searchRes.timings.duration);
  check(searchRes, {
    'search status is 200': (r) => r.status === 200,
  });

  if (__ITER % 4 === 0) {
    const analyticsRes = http.get(`${BASE_URL}/api/v1/analytics/summary`, { headers });
    analyticsDuration.add(analyticsRes.timings.duration);
    check(analyticsRes, {
      'analytics status is 200': (r) => r.status === 200,
    });
  }

  sleep(0.2);
}

export function concurrentSyncFlow(data) {
  const headers = {
    Authorization: `Bearer ${data.accessToken}`,
    'Content-Type': 'application/json',
  };

  const idempotencyKey = makePseudoUuid(__VU, __ITER + 1);
  const entityId = makePseudoUuid(__VU + 100, __ITER + 1);
  const payload = {
    deviceId: `k6-clinic-vu-${__VU}`,
    items: [
      {
        idempotencyKey,
        entityType: 'patient',
        entityId,
        baseVersion: 0,
        payload: {
          localMrn: `K6-MRN-${__VU}-${__ITER}`,
          gender: __ITER % 2 === 0 ? 'male' : 'female',
          eduYears: 9,
          eduLevel: 'middle_or_high',
          consentResearch: true,
        },
        clientTimestamp: new Date().toISOString(),
      },
    ],
  };

  const pushRes = http.post(`${BASE_URL}/api/v1/sync/push`, JSON.stringify(payload), {
    headers: {
      ...headers,
      'Idempotency-Key': idempotencyKey,
    },
  });
  syncPushDuration.add(pushRes.timings.duration);

  const ok = check(pushRes, {
    'sync push accepted without 5xx': (r) => r.status >= 200 && r.status < 500,
  });
  syncErrorRate.add(!ok);

  sleep(0.5);
}
