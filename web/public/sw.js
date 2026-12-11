/*
 * Service worker viết tay (ui-polish đợt 6, mục 3; design-wave6.md). Không dùng thư viện. Chỉ được
 * đăng ký ở production (components/pwa/register-service-worker.tsx).
 *
 *  - Tài nguyên tĩnh có hash (/_next/static/*, font nằm trong đó, /icons/*, ảnh /venues/*.webp):
 *    cache-first.
 *  - Điều hướng trang: network-first; mất mạng thì trả trang /offline. Trang KHÔNG bao giờ được ghi
 *    vào cache (HTML có dữ liệu, có thể có phiên đăng nhập).
 *  - KHÔNG bao giờ cache và không can thiệp: /api/*, /account*, /staff*, /admin* (dữ liệu cá nhân,
 *    phiên đăng nhập); thêm /booking*, /login, /register (cùng lý do).
 *  - Phiên bản cache = tham số ?v= của URL đăng ký (mã build); bản mới kích hoạt thì xoá cache cũ.
 *
 * Chạy được trong Node (vm) để test: lib/pwa-sw.test.ts nạp file này với `self` giả.
 */
"use strict";

var VERSION = new URL(self.location.href).searchParams.get("v") || "dev";
var CACHE_PREFIX = "sfc-";
var STATIC_CACHE = CACHE_PREFIX + "static-" + VERSION;
var OFFLINE_URL = "/offline";

// Đường dẫn không bao giờ cache. Khớp theo tiền tố ("/account" khớp cả "/account/bookings").
var NEVER_CACHE_PREFIXES = [
  "/api",
  "/account",
  "/staff",
  "/admin",
  "/booking",
  "/login",
  "/register",
];
var STATIC_PREFIXES = ["/_next/static/", "/icons/", "/themes/"];
var VENUE_IMAGE = /^\/venues\/[a-z]+-[0-9]+\.webp$/;

function isNeverCache(pathname) {
  return NEVER_CACHE_PREFIXES.some(function (prefix) {
    return pathname.indexOf(prefix) === 0;
  });
}

function isStaticAsset(pathname) {
  if (isNeverCache(pathname)) return false;
  return (
    STATIC_PREFIXES.some(function (prefix) {
      return pathname.indexOf(prefix) === 0;
    }) || VENUE_IMAGE.test(pathname)
  );
}

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(STATIC_CACHE).then(function (cache) {
      // Trang offline cùng các file JS / CSS nó cần, để hiện được khi mất mạng ngay lần đầu.
      return fetch(OFFLINE_URL, { cache: "reload" }).then(function (response) {
        if (!response.ok) throw new Error("offline page unavailable");
        var copy = response.clone();
        return response
          .text()
          .then(function (html) {
            var assets = html.match(/\/_next\/static\/[^"'\s\\)]+/g) || [];
            var unique = assets.filter(function (url, index) {
              return assets.indexOf(url) === index;
            });
            return Promise.all(
              unique.map(function (url) {
                return cache.add(url).catch(function () {});
              }),
            );
          })
          .then(function () {
            return cache.put(OFFLINE_URL, copy);
          });
      });
    }),
  );
  self.skipWaiting();
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches
      .keys()
      .then(function (keys) {
        return Promise.all(
          keys
            .filter(function (key) {
              return key.indexOf(CACHE_PREFIX) === 0 && key !== STATIC_CACHE;
            })
            .map(function (key) {
              return caches.delete(key);
            }),
        );
      })
      .then(function () {
        return self.clients.claim();
      }),
  );
});

function networkFirstNavigation(request) {
  return fetch(request).catch(function () {
    return caches.match(OFFLINE_URL).then(function (offline) {
      return (
        offline ||
        new Response("Bạn đang ngoại tuyến", {
          status: 503,
          headers: { "Content-Type": "text/plain; charset=utf-8" },
        })
      );
    });
  });
}

function cacheFirst(request) {
  return caches.open(STATIC_CACHE).then(function (cache) {
    return cache.match(request).then(function (hit) {
      if (hit) return hit;
      return fetch(request).then(function (response) {
        // Chỉ ghi phản hồi đầy đủ 200 (không ghi 206 từng phần, 404, 5xx)
        if (response.status === 200) cache.put(request, response.clone());
        return response;
      });
    });
  });
}

self.addEventListener("fetch", function (event) {
  var request = event.request;
  if (request.method !== "GET") return;
  var url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // API: không can thiệp, không cache
  if (url.pathname.indexOf("/api") === 0) return;
  if (request.mode === "navigate") {
    event.respondWith(networkFirstNavigation(request));
    return;
  }
  if (isStaticAsset(url.pathname)) event.respondWith(cacheFirst(request));
});
