/**
 * Supabase REST client for Pak Tameer Furnishing.
 * Uses the project's public publishable key (`sb_publishable_...`) with Row Level Security.
 * Automatically caches in sessionStorage for instant page transitions and falls back
 * gracefully to bundled `window.FR_CATALOG` when offline.
 */
(function () {
	'use strict';

	var SUPABASE_URL = 'https://wagdbqdgqxpzhqugiexf.supabase.co';
	var SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_CHkd-aEEj-QkfHak0alY5g_HCDLWmYO';
	var CACHE_KEY = 'fr_supa_catalog_v2';
	var CACHE_TTL_MS = 120 * 1000;

	var pendingCatalogPromise = null;

	function buildHeaders(extra) {
		var h = {
			'apikey': SUPABASE_PUBLISHABLE_KEY,
			'Accept': 'application/json'
		};
		if (extra) {
			Object.keys(extra).forEach(function (k) {
				h[k] = extra[k];
			});
		}
		return h;
	}

	async function restGet(path) {
		var controller = typeof AbortController === 'function' ? new AbortController() : null;
		var timer = controller ? setTimeout(function () { controller.abort(); }, 6500) : null;
		try {
			var res = await fetch(SUPABASE_URL + '/rest/v1/' + path, {
				method: 'GET',
				headers: buildHeaders(),
				signal: controller ? controller.signal : undefined
			});
			if (!res.ok) {
				throw new Error('Supabase GET ' + path + ' failed: ' + res.status);
			}
			return await res.json();
		} finally {
			if (timer) { clearTimeout(timer); }
		}
	}

	async function restInsert(table, payload, keepalive) {
		var controller = (!keepalive && typeof AbortController === 'function') ? new AbortController() : null;
		var timer = controller ? setTimeout(function () { controller.abort(); }, 7000) : null;
		try {
			var res = await fetch(SUPABASE_URL + '/rest/v1/' + table, {
				method: 'POST',
				headers: buildHeaders({
					'Content-Type': 'application/json',
					'Prefer': 'return=minimal'
				}),
				body: JSON.stringify(payload),
				keepalive: Boolean(keepalive),
				signal: controller ? controller.signal : undefined
			});
			if (!res.ok) {
				var errText = '';
				try { errText = await res.text(); } catch (e) {}
				throw new Error('Supabase INSERT ' + table + ' failed: ' + res.status + (errText ? ' ' + errText : ''));
			}
			return true;
		} finally {
			if (timer) { clearTimeout(timer); }
		}
	}

	async function fetchAllProducts() {
		var pageSize = 1000;
		var offset = 0;
		var all = [];
		while (true) {
			var rows = await restGet(
				'products?select=id,name,slug,sku,price,regular_price,sale_price,on_sale,short_description,description,images,categories&is_active=eq.true&order=id.desc&limit=' + pageSize + '&offset=' + offset
			);
			if (!Array.isArray(rows) || !rows.length) {
				break;
			}
			all = all.concat(rows);
			if (rows.length < pageSize) {
				break;
			}
			offset += pageSize;
		}
		return all;
	}

	function normalizeCatalog(catRows, prodRows, pageRows, settingsRows, projectRows, serviceRows) {
		var fallback = window.FR_CATALOG || { categories: [], products: [], pages: {} };
		var categories = [];
		var banners = Object.assign({}, fallback.categoryBanners || {});

		(catRows || []).forEach(function (c) {
			categories.push({
				id: Number(c.id),
				name: c.name || '',
				slug: c.slug || '',
				parent: c.parent_id ? Number(c.parent_id) : 0,
				count: Number(c.product_count) || 0,
				description: c.description || ''
			});
			if (c.banner_img) {
				banners[c.slug] = {
					img: c.banner_img,
					style: c.banner_style || ''
				};
			}
		});

		var products = (prodRows || []).map(function (p) {
			return {
				id: Number(p.id),
				name: p.name || '',
				slug: p.slug || '',
				sku: p.sku || '',
				price: Number(p.price) || 0,
				regular_price: Number(p.regular_price) || 0,
				sale_price: Number(p.sale_price) || 0,
				on_sale: Boolean(p.on_sale),
				short_description: p.short_description || '',
				description: p.description || '',
				images: Array.isArray(p.images) ? p.images : [],
				categories: Array.isArray(p.categories) ? p.categories : []
			};
		});

		var pages = Object.assign({}, fallback.pages || {});
		(pageRows || []).forEach(function (pg) {
			if (pg && pg.slug) {
				pages[pg.slug] = {
					title: pg.title || pg.slug,
					html: pg.html || ''
				};
			}
		});

		var siteSettings = (Array.isArray(settingsRows) && settingsRows[0])
			? settingsRows[0]
			: (fallback.siteSettings || null);

		return {
			source: 'supabase',
			categories: categories,
			products: products,
			categoryBanners: banners,
			pages: pages,
			siteSettings: siteSettings,
			projects: Array.isArray(projectRows) ? projectRows : (fallback.projects || []),
			services: Array.isArray(serviceRows) ? serviceRows : (fallback.services || [])
		};
	}

	function readSessionCache() {
		try {
			var raw = window.sessionStorage.getItem(CACHE_KEY);
			if (!raw) { return null; }
			var parsed = JSON.parse(raw);
			if (!parsed || !parsed.ts || (Date.now() - parsed.ts) > CACHE_TTL_MS || !parsed.data) {
				return null;
			}
			return parsed.data;
		} catch (e) {
			return null;
		}
	}

	function writeSessionCache(catalogData) {
		try {
			window.sessionStorage.setItem(CACHE_KEY, JSON.stringify({
				ts: Date.now(),
				data: catalogData
			}));
		} catch (e) {
			// Ignore sessionStorage quota issues (~2 MB JSON may exceed strict 5MB browsers if full)
		}
	}

	async function loadCatalog(forceRefresh) {
		if (!forceRefresh) {
			var cached = readSessionCache();
			if (cached && cached.products && cached.products.length) {
				window.FR_CATALOG = cached;
				return cached;
			}
		}

		if (pendingCatalogPromise && !forceRefresh) {
			return pendingCatalogPromise;
		}

		pendingCatalogPromise = (async function () {
			try {
				var results = await Promise.all([
					restGet('categories?select=id,name,slug,parent_id,product_count,description,banner_img,banner_style,sort_order&order=sort_order.asc'),
					fetchAllProducts(),
					restGet('pages?select=slug,title,html'),
					restGet('site_settings?id=eq.default&select=*').catch(function () { return []; }),
					restGet('projects?status=eq.published&select=id,title,category,location,description,image_url,created_at&order=created_at.desc').catch(function () { return []; }),
					restGet('services?status=eq.published&select=id,title,category,description,image_url,created_at&order=created_at.desc').catch(function () { return []; })
				]);
				var normalized = normalizeCatalog(results[0], results[1], results[2], results[3], results[4], results[5]);
				if (normalized.products.length) {
					window.FR_CATALOG = normalized;
					writeSessionCache(normalized);
					return normalized;
				}
			} catch (err) {
				if (window.console && typeof window.console.warn === 'function') {
					window.console.warn('[PakTameer Supabase] Using local offline catalog fallback:', err && err.message ? err.message : err);
				}
			}
			var local = window.FR_CATALOG || { categories: [], products: [], pages: {}, source: 'offline' };
			local.source = local.source || 'offline';
			return local;
		})();

		return pendingCatalogPromise;
	}

	async function submitOrder(orderPayload) {
		await restInsert('orders', orderPayload);
		return { ok: true, remote: true };
	}

	async function submitEnquiry(enquiryPayload) {
		await restInsert('enquiries', enquiryPayload);
		return { ok: true, remote: true };
	}

	async function trackPageView(pagePath) {
		try {
			if (typeof navigator !== 'undefined' && navigator.onLine === false) { return; }
			var rawFile = (window.location.pathname.split('/').pop() || 'index.html');
			if (/^admin\.html$/i.test(rawFile)) { return; }
			var rawSearch = window.location.search || '';
			var path = String(pagePath || (rawFile + (rawSearch && rawSearch.length <= 60 ? rawSearch : ''))).slice(0, 160);
			var throttleKey = 'fr_pv_ts_' + path;
			var now = Date.now();
			try {
				var prev = Number(window.sessionStorage.getItem(throttleKey) || 0);
				if (prev && (now - prev) < 2000) { return; }
				window.sessionStorage.setItem(throttleKey, String(now));
			} catch (e) {}
			await restInsert('page_views', { page_path: path }, true);
		} catch (e) {
			// Ignore page view tracking errors offline or when blocked
		}
	}

	window.FR_SUPABASE = {
		url: SUPABASE_URL,
		publishableKey: SUPABASE_PUBLISHABLE_KEY,
		loadCatalog: loadCatalog,
		submitOrder: submitOrder,
		submitEnquiry: submitEnquiry,
		trackPageView: trackPageView
	};

	// Fire immediately on page load so even millisecond visits are captured via keepalive
	trackPageView();
})();
