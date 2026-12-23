/**
 * Pak Tameer Furnishing — Admin Dashboard Controller
 * Connects directly to Supabase Auth, PostgREST Data API, and Supabase Storage.
 * Zero fabricated metrics: displays actual database counts, analytics, and audit logs.
 */
(function () {
	'use strict';

	var SUPABASE_URL = 'https://lioktmdmexclrdqdqlio.supabase.co';
	var SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_XeWzjrAJm9Gt1s5W3RyhGA_NP2PVeYL';
	var SESSION_KEY = 'pt_supa_admin_session_v1';
	var PRODUCTS_PER_PAGE = 25;
	var MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
	var ALLOWED_MIME = ['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/gif'];

	var state = {
		session: null,
		authMode: 'signin',
		activeView: 'overview',
		chartMode: 'traffic',
		dateRange: '30',
		categories: [],
		products: [],
		orders: [],
		enquiries: [],
		pages: [],
		projects: [],
		services: [],
		settings: null,
		activityLogs: [],
		pageViews: [],
		admins: [],
		mediaFiles: [],
		prodPage: 1
	};

	function $(id) { return document.getElementById(id); }

	function escapeHtml(str) {
		return String(str == null ? '' : str)
			.replace(/&/g, '&amp;')
			.replace(/</g, '&lt;')
			.replace(/>/g, '&gt;')
			.replace(/"/g, '&quot;')
			.replace(/'/g, '&#39;');
	}

	function formatPrice(amount) {
		return '\u20a8 ' + Math.round(Number(amount) || 0).toLocaleString('en-US');
	}

	function formatDate(iso) {
		if (!iso) { return '—'; }
		try {
			return new Date(iso).toLocaleDateString('en-PK', { year: 'numeric', month: 'short', day: 'numeric' });
		} catch (e) {
			return String(iso).slice(0, 10);
		}
	}

	function formatDateTime(iso) {
		if (!iso) { return '—'; }
		try {
			return new Date(iso).toLocaleString('en-PK', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
		} catch (e) {
			return String(iso).slice(0, 16);
		}
	}

	function formatBytes(bytes) {
		var n = Number(bytes) || 0;
		if (!n) { return '—'; }
		if (n < 1024) { return n + ' B'; }
		if (n < 1024 * 1024) { return (n / 1024).toFixed(1) + ' KB'; }
		return (n / (1024 * 1024)).toFixed(2) + ' MB';
	}

	function slugify(str) {
		return String(str || '')
			.toLowerCase()
			.replace(/&/g, ' and ')
			.replace(/[^a-z0-9]+/g, '-')
			.replace(/^-+|-+$/g, '') || ('item-' + Date.now());
	}

	function normalizeWaPhone(raw) {
		var digits = String(raw || '').replace(/[^0-9]/g, '');
		if (!digits) { return ''; }
		if (digits.indexOf('00') === 0) { digits = digits.slice(2); }
		if (digits.charAt(0) === '0') { digits = '92' + digits.slice(1); }
		return digits;
	}

	function withinDateRange(iso) {
		if (state.dateRange === 'all' || !iso) { return true; }
		var days = parseInt(state.dateRange, 10) || 30;
		var cutoff = Date.now() - days * 86400000;
		var ts = new Date(iso).getTime();
		return isFinite(ts) && ts >= cutoff;
	}

	function showAuthAlert(msg, isError) {
		var el = $('pt-auth-alert');
		if (!el) { return; }
		el.textContent = msg;
		el.className = 'pt-alert' + (isError ? ' pt-alert--error' : '');
		el.hidden = !msg;
	}

	function showToast(msg, isError) {
		var el = $('pt-admin-toast');
		if (!el) { return; }
		el.textContent = msg;
		el.className = 'pt-toast' + (isError ? ' pt-toast--error' : '');
		el.hidden = false;
		clearTimeout(el._timer);
		el._timer = setTimeout(function () { el.hidden = true; }, 4200);
	}

	function openConfirm(title, message, confirmLabel, onConfirm) {
		var dlg = $('pt-confirm-modal');
		$('pt-confirm-title').textContent = title || 'Confirm Action';
		$('pt-confirm-message').textContent = message;
		var okBtn = $('pt-confirm-ok');
		okBtn.textContent = confirmLabel || 'Delete';
		okBtn.onclick = async function () {
			okBtn.disabled = true;
			try {
				await onConfirm();
				dlg.close();
			} catch (err) {
				showToast('Action failed: ' + (err && err.message ? err.message : err), true);
			} finally {
				okBtn.disabled = false;
			}
		};
		dlg.showModal();
	}

	function saveSession(sess) {
		state.session = sess;
		try {
			if (sess) {
				window.localStorage.setItem(SESSION_KEY, JSON.stringify(sess));
			} else {
				window.localStorage.removeItem(SESSION_KEY);
			}
		} catch (e) {}
	}

	function loadSavedSession() {
		try {
			var raw = window.localStorage.getItem(SESSION_KEY);
			return raw ? JSON.parse(raw) : null;
		} catch (e) {
			return null;
		}
	}

	function clearStorefrontCache() {
		try {
			window.sessionStorage.removeItem('fr_supa_catalog_v1');
			window.sessionStorage.removeItem('fr_supa_catalog_v2');
		} catch (e) {}
	}

	function syncImagePreview(inputId, previewId) {
		var inp = $(inputId);
		var img = $(previewId);
		if (!img) { return; }
		var val = inp ? inp.value.trim() : '';
		img.onerror = function () { img.src = 'assets/images/site-icon-100.png'; };
		img.src = val || 'assets/images/site-icon-100.png';
	}

	/* ----------------------------------------------------- Supabase API */

	async function authRequest(path, body) {
		var res = await fetch(SUPABASE_URL + '/auth/v1/' + path, {
			method: 'POST',
			headers: {
				'apikey': SUPABASE_PUBLISHABLE_KEY,
				'Content-Type': 'application/json'
			},
			body: JSON.stringify(body)
		});
		var data = await res.json();
		if (!res.ok) {
			throw new Error(data.msg || data.error_description || data.error || ('Auth HTTP ' + res.status));
		}
		return data;
	}

	async function ensureFreshSession() {
		var sess = state.session;
		if (!sess || !sess.access_token) { throw new Error('Not signed in'); }
		var nowSec = Math.floor(Date.now() / 1000);
		if (sess.expires_at && nowSec > (sess.expires_at - 60) && sess.refresh_token) {
			var refreshed = await authRequest('token?grant_type=refresh_token', { refresh_token: sess.refresh_token });
			saveSession({
				access_token: refreshed.access_token,
				refresh_token: refreshed.refresh_token,
				expires_at: refreshed.expires_at || (nowSec + (refreshed.expires_in || 3600)),
				user: refreshed.user || sess.user
			});
		}
		return state.session.access_token;
	}

	async function apiFetch(path, options) {
		var token = await ensureFreshSession();
		var opts = options || {};
		var headers = {
			'apikey': SUPABASE_PUBLISHABLE_KEY,
			'Authorization': 'Bearer ' + token,
			'Accept': 'application/json'
		};
		if (opts.headers) {
			Object.keys(opts.headers).forEach(function (k) { headers[k] = opts.headers[k]; });
		}
		var res = await fetch(SUPABASE_URL + '/rest/v1/' + path, {
			method: opts.method || 'GET',
			headers: headers,
			body: opts.body
		});
		if (!res.ok) {
			var txt = await res.text();
			throw new Error(txt || ('Request failed (' + res.status + ')'));
		}
		if (res.status === 204) { return null; }
		var text = await res.text();
		return text ? JSON.parse(text) : null;
	}

	async function verifyAdminAccess() {
		if (!state.session || !state.session.user || !state.session.user.id) { return false; }
		var rows = await apiFetch(
			'admin_users?user_id=eq.' + encodeURIComponent(state.session.user.id) + '&select=user_id,email,created_at'
		);
		return Array.isArray(rows) && rows.length > 0;
	}

	async function logActivity(action, entityType, entityLabel) {
		try {
			var email = (state.session && state.session.user && state.session.user.email) || 'admin';
			await apiFetch('activity_logs', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json', 'Prefer': 'return=minimal' },
				body: JSON.stringify({
					actor_email: email,
					action: action,
					entity_type: entityType,
					entity_label: String(entityLabel || '').slice(0, 140)
				})
			});
		} catch (e) { /* non-blocking audit log */ }
	}

	async function uploadStorageFile(file) {
		if (!file) { throw new Error('No file selected'); }
		if (ALLOWED_MIME.indexOf(file.type) === -1) {
			throw new Error('Unsupported file type (' + (file.type || 'unknown') + '). Use JPG, PNG, WebP, AVIF, or GIF.');
		}
		if (file.size > MAX_UPLOAD_BYTES) {
			throw new Error('File exceeds 5 MB limit (' + formatBytes(file.size) + ').');
		}
		var token = await ensureFreshSession();
		var cleanName = file.name.replace(/[^a-zA-Z0-9._-]+/g, '-').toLowerCase();
		var objectPath = Date.now() + '-' + cleanName;
		var res = await fetch(SUPABASE_URL + '/storage/v1/object/product-images/' + encodeURIComponent(objectPath), {
			method: 'POST',
			headers: {
				'apikey': SUPABASE_PUBLISHABLE_KEY,
				'Authorization': 'Bearer ' + token,
				'x-upsert': 'true',
				'Content-Type': file.type
			},
			body: file
		});
		if (!res.ok) {
			throw new Error('Upload failed: ' + (await res.text()));
		}
		await logActivity('Uploaded media', 'Media Library', objectPath);
		return SUPABASE_URL + '/storage/v1/object/public/product-images/' + encodeURIComponent(objectPath);
	}

	async function listStorageMedia() {
		var token = await ensureFreshSession();
		var res = await fetch(SUPABASE_URL + '/storage/v1/object/list/product-images', {
			method: 'POST',
			headers: {
				'apikey': SUPABASE_PUBLISHABLE_KEY,
				'Authorization': 'Bearer ' + token,
				'Content-Type': 'application/json'
			},
			body: JSON.stringify({
				prefix: '',
				limit: 200,
				offset: 0,
				sortBy: { column: 'created_at', order: 'desc' }
			})
		});
		if (!res.ok) {
			throw new Error('Media list failed: ' + (await res.text()));
		}
		var list = await res.json();
		return Array.isArray(list) ? list.filter(function (item) { return item && item.name && item.id; }) : [];
	}

	async function deleteStorageMedia(name) {
		var token = await ensureFreshSession();
		var res = await fetch(SUPABASE_URL + '/storage/v1/object/product-images/' + encodeURIComponent(name), {
			method: 'DELETE',
			headers: {
				'apikey': SUPABASE_PUBLISHABLE_KEY,
				'Authorization': 'Bearer ' + token
			}
		});
		if (!res.ok) {
			throw new Error('Delete failed: ' + (await res.text()));
		}
	}

	async function fetchAllProducts() {
		var pageSize = 1000;
		var offset = 0;
		var all = [];
		while (true) {
			var rows = await apiFetch(
				'products?select=id,name,slug,sku,price,regular_price,sale_price,on_sale,short_description,description,images,categories,is_active,created_at&order=id.desc&limit=' + pageSize + '&offset=' + offset
			);
			if (!Array.isArray(rows) || !rows.length) { break; }
			all = all.concat(rows);
			if (rows.length < pageSize) { break; }
			offset += pageSize;
		}
		return all;
	}

	async function loadAllData() {
		try {
			var results = await Promise.all([
				apiFetch('categories?select=id,name,slug,parent_id,product_count,description,banner_img,sort_order&order=sort_order.asc'),
				fetchAllProducts(),
				apiFetch('orders?select=id,order_number,customer_name,first_name,last_name,phone,email,city,address,order_notes,payment_method,payment_label,items,subtotal,shipping_fee,total,status,created_at&order=created_at.desc&limit=500'),
				apiFetch('enquiries?select=id,product_id,product_name,customer_name,phone,email,city,message,status,created_at&order=created_at.desc&limit=500'),
				apiFetch('pages?select=slug,title,html,updated_at&order=slug.asc'),
				apiFetch('projects?select=id,title,category,location,description,image_url,status,created_at&order=created_at.desc'),
				apiFetch('services?select=id,title,category,description,image_url,status,created_at&order=created_at.desc'),
				apiFetch('site_settings?id=eq.default&select=*'),
				apiFetch('activity_logs?select=id,actor_email,action,entity_type,entity_label,created_at&order=created_at.desc&limit=25'),
				apiFetch('page_views?select=id,page_path,created_at&order=created_at.desc&limit=2000'),
				apiFetch('admin_users?select=user_id,email,created_at&order=created_at.asc'),
				listStorageMedia().catch(function () { return []; })
			]);

			state.categories = results[0] || [];
			state.products = results[1] || [];
			state.orders = results[2] || [];
			state.enquiries = results[3] || [];
			state.pages = results[4] || [];
			state.projects = results[5] || [];
			state.services = results[6] || [];
			state.settings = (results[7] && results[7][0]) || null;
			state.activityLogs = results[8] || [];
			state.pageViews = results[9] || [];
			state.admins = results[10] || [];
			state.mediaFiles = results[11] || [];

			renderAll();
		} catch (err) {
			showToast('Failed to load Supabase data: ' + (err && err.message ? err.message : err), true);
		}
	}

	function renderAll() {
		renderNavBadges();
		renderNotifications();
		populateCategorySelects();
		populateSettingsForms();
		renderOverview();
		renderOrders();
		renderProducts();
		renderCategories();
		renderProjects();
		renderServices();
		renderEnquiries();
		renderPages();
		renderMediaLibrary();
		renderUsers();
	}

	/* -------------------------------------------------------- Renderers */

	function renderNavBadges() {
		$('pt-nav-products-count').textContent = String(state.products.length);
		$('pt-nav-cats-count').textContent = String(state.categories.length);
		$('pt-nav-projects-count').textContent = String(state.projects.length);
		$('pt-nav-services-count').textContent = String(state.services.length);
		$('pt-nav-orders-count').textContent = String(state.orders.length);
		var unread = state.enquiries.filter(function (e) { return (e.status || 'New') === 'New'; }).length;
		$('pt-nav-enq-count').textContent = String(unread);
	}

	function renderNotifications() {
		var unreadMsgs = state.enquiries.filter(function (e) { return (e.status || 'New') === 'New'; });
		var newOrders = state.orders.filter(function (o) { return o.status === 'Received'; });
		var totalAlerts = unreadMsgs.length + newOrders.length;

		var badge = $('pt-notif-count');
		badge.textContent = String(totalAlerts);
		badge.hidden = totalAlerts === 0;

		var list = [];
		newOrders.slice(0, 5).forEach(function (o) {
			list.push(
				'<button type="button" class="pt-notif-item" data-jump-view="orders">' +
				'<strong>New order ' + escapeHtml(o.order_number) + '</strong>' +
				'<span>' + escapeHtml(o.customer_name) + ' &middot; ' + formatPrice(o.total) + '</span>' +
				'</button>'
			);
		});
		unreadMsgs.slice(0, 5).forEach(function (m) {
			list.push(
				'<button type="button" class="pt-notif-item" data-open-msg="' + m.id + '">' +
				'<strong>Unread message from ' + escapeHtml(m.customer_name || 'Guest') + '</strong>' +
				'<span>' + escapeHtml(m.product_name) + '</span>' +
				'</button>'
			);
		});

		$('pt-notif-list').innerHTML = list.length
			? list.join('')
			: '<div class="pt-notif-item"><span>No unread customer messages or new orders right now.</span></div>';
	}

	function renderAnalyticsChart() {
		var box = $('pt-overview-chart');
		if (!box) { return; }

		if (state.chartMode === 'rooms') {
			var roots = state.categories
				.filter(function (c) { return !c.parent_id && c.slug !== 'sale-items' && c.slug !== 'new-arrivals' && c.slug !== 'uncategorized'; })
				.sort(function (a, b) { return (b.product_count || 0) - (a.product_count || 0); })
				.slice(0, 8);

			if (!roots.length) {
				box.innerHTML = '<div class="pt-empty-state"><strong>No room categories found</strong><p>Add categories in Category Management to inspect distribution.</p></div>';
				return;
			}
			drawBarSvg(box, roots.map(function (r) {
				return { label: r.name, value: Number(r.product_count) || 0, title: r.name + ': ' + (r.product_count || 0) + ' products' };
			}), '#265847');
			return;
		}

		// Traffic & Orders (real page_views + real orders grouped by date)
		var rangedViews = state.pageViews.filter(function (v) { return withinDateRange(v.created_at); });
		var rangedOrders = state.orders.filter(function (o) { return withinDateRange(o.created_at); });

		if (!rangedViews.length && !rangedOrders.length) {
			box.innerHTML =
				'<div class="pt-empty-state">' +
				'  <strong>No visitor page views or orders recorded in this date range</strong>' +
				'  <p>Storefront page views are logged automatically to <code>public.page_views</code> when customers browse <code>index.html</code>, <code>shop.html</code>, or <code>product.html</code>, and checkout orders appear from <code>public.orders</code>.</p>' +
				'</div>';
			return;
		}

		var buckets = {};
		rangedViews.forEach(function (v) {
			var day = String(v.created_at || '').slice(0, 10);
			if (!day) { return; }
			if (!buckets[day]) { buckets[day] = { views: 0, orders: 0 }; }
			buckets[day].views += 1;
		});
		rangedOrders.forEach(function (o) {
			var day = String(o.created_at || '').slice(0, 10);
			if (!day) { return; }
			if (!buckets[day]) { buckets[day] = { views: 0, orders: 0 }; }
			buckets[day].orders += 1;
		});

		var days = Object.keys(buckets).sort().slice(-10);
		drawBarSvg(box, days.map(function (d) {
			return {
				label: d.slice(5),
				value: buckets[d].views,
				title: d + ' — Page Views: ' + buckets[d].views + ', Orders: ' + buckets[d].orders
			};
		}), '#265847');
	}

	function drawBarSvg(container, items, fillHex) {
		var w = 660;
		var h = 225;
		var padL = 40;
		var padR = 16;
		var padT = 24;
		var padB = 34;
		var plotW = w - padL - padR;
		var plotH = h - padT - padB;
		var maxVal = Math.max.apply(null, items.map(function (d) { return d.value; }).concat([1]));
		var step = plotW / items.length;
		var barW = Math.min(42, Math.max(18, step * 0.48));

		var gridLines = [0, 0.25, 0.5, 0.75, 1].map(function (ratio) {
			var y = Math.round(padT + plotH * (1 - ratio));
			var tick = Math.round(maxVal * ratio);
			return '<line x1="' + padL + '" y1="' + y + '" x2="' + (w - padR) + '" y2="' + y + '" stroke="#E1E7E0" stroke-dasharray="3 4" stroke-width="1"/>' +
				'<text x="' + (padL - 8) + '" y="' + (y + 3) + '" text-anchor="end" fill="#586862" font-size="10">' + tick + '</text>';
		}).join('');

		var bars = items.map(function (d, i) {
			var cx = padL + step * i + step / 2;
			var x = Math.round(cx - barW / 2);
			var bh = d.value > 0 ? Math.max(6, Math.round((d.value / maxVal) * plotH)) : 3;
			var y = Math.round(padT + plotH - bh);
			return '<rect class="pt-chart-bar" x="' + x + '" y="' + y + '" width="' + barW + '" height="' + bh + '" rx="5" fill="' + fillHex + '"><title>' + escapeHtml(d.title) + '</title></rect>' +
				'<text x="' + cx + '" y="' + (y - 6) + '" text-anchor="middle" fill="#1F2027" font-size="10.5" font-weight="600">' + d.value + '</text>' +
				'<text x="' + cx + '" y="' + (h - 10) + '" text-anchor="middle" fill="#586862" font-size="10">' + escapeHtml(String(d.label).slice(0, 12)) + '</text>';
		}).join('');

		container.innerHTML = '<svg class="pt-chart-svg" viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="Analytics bar chart">' + gridLines + bars + '</svg>';
	}

	function renderOverview() {
		var publishedProds = state.products.filter(function (p) { return p.is_active !== false; }).length;
		var saleCount = state.products.filter(function (p) { return p.on_sale; }).length;
		var topCats = state.categories.filter(function (c) { return !c.parent_id; }).length;
		var unreadEnq = state.enquiries.filter(function (e) { return (e.status || 'New') === 'New'; }).length;
		var publishedProj = state.projects.filter(function (p) { return p.status === 'published'; }).length;

		var rangedOrders = state.orders.filter(function (o) { return withinDateRange(o.created_at) && o.status !== 'Cancelled'; });
		var rangedRevenue = rangedOrders.reduce(function (s, o) { return s + (Number(o.total) || 0); }, 0);
		var rangedViewsList = state.pageViews.filter(function (v) { return withinDateRange(v.created_at); });
		var rangedViews = rangedViewsList.length;

		$('kpi-products').textContent = state.products.length.toLocaleString('en-US');
		$('kpi-products-meta').textContent = publishedProds + ' published · ' + saleCount + ' on sale';
		$('kpi-categories').textContent = String(state.categories.length);
		$('kpi-categories-meta').textContent = topCats + ' top-level categories';
		$('kpi-enquiries').textContent = String(state.enquiries.length);
		$('kpi-enquiries-meta').textContent = unreadEnq + ' unread';
		$('kpi-projects').textContent = String(state.projects.length);
		$('kpi-projects-meta').textContent = publishedProj + ' published';
		$('kpi-views').textContent = rangedViews.toLocaleString('en-US');
		$('kpi-views-meta').textContent = state.dateRange === 'all' ? 'All recorded visits' : ('Last ' + state.dateRange + ' days');
		$('kpi-revenue').textContent = formatPrice(rangedRevenue);
		$('kpi-orders-meta').textContent = rangedOrders.length + ' active orders';

		if ($('card-live-products')) { $('card-live-products').textContent = publishedProds.toLocaleString('en-US'); }
		if ($('card-live-cats')) { $('card-live-cats').textContent = String(state.categories.length); }
		if ($('card-live-services')) { $('card-live-services').textContent = String(state.services.length); }

		renderAnalyticsChart();

		var topPagesStrip = $('pt-top-pages-strip');
		if (topPagesStrip) {
			if (rangedViewsList.length) {
				var pageCounts = {};
				rangedViewsList.forEach(function (v) {
					var key = v.page_path || 'index.html';
					pageCounts[key] = (pageCounts[key] || 0) + 1;
				});
				var topPages = Object.keys(pageCounts).sort(function (a, b) { return pageCounts[b] - pageCounts[a]; }).slice(0, 5);
				topPagesStrip.innerHTML = '<span class="pt-top-pages__label">Top visited pages:</span>' +
					topPages.map(function (pg) {
						return '<span class="pt-page-chip">' + escapeHtml(pg) + ' <strong>' + pageCounts[pg] + '</strong></span>';
					}).join('');
				topPagesStrip.hidden = false;
			} else {
				topPagesStrip.hidden = true;
			}
		}

		var showcaseBox = $('pt-featured-products-strip');
		if (showcaseBox) {
			var showcaseItems = state.products.filter(function (p) { return p.is_active !== false; }).slice(0, 4);
			showcaseBox.innerHTML = showcaseItems.length
				? showcaseItems.map(function (p) {
					var img = (p.images && p.images[0] && p.images[0].src) ? p.images[0].src : 'assets/images/site-icon-300.png';
					var cat = (p.categories && p.categories[0]) ? p.categories[0].name : 'Pak Tameer';
					return '<button type="button" class="pt-mini-prod" data-edit-prod="' + p.id + '">' +
						'<img src="' + escapeHtml(img) + '" alt="" loading="lazy">' +
						'<div class="pt-mini-prod__body">' +
						'<span class="pt-mini-prod__cat">' + escapeHtml(cat) + '</span>' +
						'<strong class="pt-mini-prod__name">' + escapeHtml(p.name) + '</strong>' +
						'<span class="pt-mini-prod__price">' + formatPrice(p.price) + '</span>' +
						'</div></button>';
				}).join('')
				: '<div class="pt-empty-state"><strong>No products yet</strong><p>Use + Add Product to add your first piece.</p></div>';
		}

		var recentOrders = state.orders.slice(0, 5);
		$('pt-recent-orders-body').innerHTML = recentOrders.length
			? recentOrders.map(function (o) {
				return '<tr>' +
					'<td><strong>' + escapeHtml(o.order_number) + '</strong></td>' +
					'<td>' + escapeHtml(o.customer_name) + '</td>' +
					'<td>' + escapeHtml(o.city) + '</td>' +
					'<td>' + formatPrice(o.total) + '</td>' +
					'<td><span class="pt-pill">' + escapeHtml(o.status) + '</span></td>' +
					'</tr>';
			}).join('')
			: '<tr><td colspan="5" class="pt-table-meta">No checkout orders have been submitted yet.</td></tr>';

		$('pt-activity-feed').innerHTML = state.activityLogs.length
			? state.activityLogs.slice(0, 6).map(function (act) {
				return '<div class="pt-activity-item">' +
					'<div class="pt-activity-item__top"><strong>' + escapeHtml(act.action) + '</strong><span>' + escapeHtml(formatDateTime(act.created_at)) + '</span></div>' +
					'<div class="pt-activity-item__meta">' + escapeHtml(act.entity_type + (act.entity_label ? ': ' + act.entity_label : '')) + '</div>' +
					'</div>';
			}).join('')
			: '<div class="pt-empty-state"><strong>No recent activity</strong><p>Admin updates to products, orders, categories, and settings will appear here automatically.</p></div>';

		var recentMsgs = state.enquiries.slice(0, 4);
		$('pt-recent-enq-feed').innerHTML = recentMsgs.length
			? recentMsgs.map(function (m) {
				var st = m.status || 'New';
				var cls = st === 'New' ? 'pt-pill pt-pill--unread' : 'pt-pill';
				return '<button type="button" class="pt-enq-item pt-enq-item--btn" data-open-msg="' + m.id + '">' +
					'<div class="pt-enq-item__top"><strong>' + escapeHtml(m.customer_name || 'Customer') + '</strong><span class="' + cls + '">' + escapeHtml(st) + '</span></div>' +
					'<div class="pt-enq-item__msg">' + escapeHtml(m.product_name) + ' &middot; ' + escapeHtml((m.message || '').slice(0, 55)) + '</div>' +
					'</button>';
			}).join('')
			: '<div class="pt-empty-state"><strong>No messages yet</strong><p>Customer enquiries sent from product pages will appear here.</p></div>';
	}

	function populateCategorySelects() {
		var sorted = state.categories.slice().sort(function (a, b) { return a.name.localeCompare(b.name); });
		var filterEl = $('products-cat-filter');
		if (filterEl) {
			var cur = filterEl.value;
			filterEl.innerHTML = '<option value="">All categories (' + sorted.length + ')</option>' +
				sorted.map(function (c) { return '<option value="' + escapeHtml(c.slug) + '">' + escapeHtml(c.name) + '</option>'; }).join('');
			filterEl.value = cur;
		}
		var parentEl = $('cat-parent');
		if (parentEl) {
			parentEl.innerHTML = '<option value="">None (Top-level)</option>' +
				sorted.map(function (c) { return '<option value="' + c.id + '">' + escapeHtml(c.name) + '</option>'; }).join('');
		}
	}

	function populateSettingsForms() {
		var s = state.settings || {};
		$('cm-hero-eyebrow').value = s.hero_eyebrow || 'Wedding deals are here';
		$('cm-hero-heading').value = s.hero_heading || 'Upto 45% off. Furniture for your forever home';
		$('cm-hero-cta').value = s.hero_cta || 'Shop Now';

		$('set-title').value = s.site_title || 'Pak Tameer – Best Furniture Store in Pakistan';
		$('set-logo').value = s.logo_url || 'assets/images/paktameer-logo.svg';
		syncImagePreview('set-logo', 'set-logo-preview');
		$('set-meta-desc').value = s.meta_description || '';
		$('set-email').value = s.email || 'info@paktameer.com';
		$('set-whatsapp').value = s.whatsapp_number || '9203111444424';
		$('set-phone-1').value = s.primary_phone || '0311 1444424';
		$('set-phone-2').value = s.secondary_phone || '0317 1774424';
		$('set-phone-dha').value = s.dha_phone || '0311 1155052';
		$('set-fb').value = s.facebook_url || 'https://www.facebook.com/paktameer1/';
		$('set-ig').value = s.instagram_url || 'https://www.instagram.com/paktameer/';
		$('set-showroom-1').value = s.showroom_1 || '';
		$('set-showroom-2').value = s.showroom_2 || '';
		$('set-footer-blurb').value = s.footer_blurb || '';
	}

	function renderProducts() {
		var q = ($('products-search').value || '').trim().toLowerCase();
		var catSlug = $('products-cat-filter').value;
		var statusFilter = $('products-status-filter').value;

		var filtered = state.products.filter(function (p) {
			if (statusFilter === 'published' && p.is_active === false) { return false; }
			if (statusFilter === 'draft' && p.is_active !== false) { return false; }
			if (statusFilter === 'sale' && !p.on_sale) { return false; }
			if (catSlug && !(p.categories || []).some(function (c) { return c.slug === catSlug; })) { return false; }
			if (q) {
				var hay = (p.name + ' ' + p.slug + ' ' + (p.sku || '')).toLowerCase();
				if (hay.indexOf(q) === -1) { return false; }
			}
			return true;
		});

		var totalPages = Math.max(1, Math.ceil(filtered.length / PRODUCTS_PER_PAGE));
		if (state.prodPage > totalPages) { state.prodPage = totalPages; }
		var start = (state.prodPage - 1) * PRODUCTS_PER_PAGE;
		var slice = filtered.slice(start, start + PRODUCTS_PER_PAGE);

		$('products-count-meta').textContent = 'Showing ' + (filtered.length ? (start + 1) : 0) + '–' + (start + slice.length) + ' of ' + filtered.length + ' products';

		$('products-table-body').innerHTML = slice.length
			? slice.map(function (p) {
				var thumb = (p.images && p.images[0]) ? (p.images[0].thumb || p.images[0].src) : 'assets/images/site-icon-100.png';
				var cats = (p.categories || []).slice(0, 2).map(function (c) {
					return '<span class="pt-pill pt-pill--muted">' + escapeHtml(c.name) + '</span>';
				}).join(' ');
				var statusBadge = p.is_active === false
					? '<span class="pt-pill pt-pill--muted">Draft</span>'
					: '<span class="pt-pill pt-pill--success">Published</span>';
				var availBadge = p.on_sale ? '<span class="pt-pill pt-pill--sale">On Sale</span>' : '<span class="pt-pill">Available</span>';
				var priceHtml = p.on_sale && p.regular_price > p.price
					? '<del style="color:var(--pt-muted);font-size:0.78rem;">' + formatPrice(p.regular_price) + '</del><br><strong>' + formatPrice(p.price) + '</strong>'
					: '<strong>' + formatPrice(p.price) + '</strong>';

				return '<tr>' +
					'<td data-label="Product"><div class="pt-prod-cell"><img class="pt-prod-thumb" src="' + escapeHtml(thumb) + '" alt="" loading="lazy" onerror="this.src=\'assets/images/site-icon-100.png\'"><div><span class="pt-prod-title">' + escapeHtml(p.name) + '</span><span class="pt-prod-sub">ID ' + p.id + (p.sku ? ' · ' + escapeHtml(p.sku) : '') + '</span></div></div></td>' +
					'<td data-label="Category">' + (cats || '—') + '</td>' +
					'<td data-label="Price">' + priceHtml + '</td>' +
					'<td data-label="Availability">' + availBadge + '</td>' +
					'<td data-label="Status">' + statusBadge + '</td>' +
					'<td data-label="Actions"><div class="pt-row-actions">' +
					'  <button type="button" class="pt-btn pt-btn--ghost pt-btn--sm" data-edit-prod="' + p.id + '">Edit</button>' +
					'  <button type="button" class="pt-btn pt-btn--danger pt-btn--sm" data-del-prod="' + p.id + '">Delete</button>' +
					'</div></td>' +
					'</tr>';
			}).join('')
			: '<tr><td colspan="6" class="pt-table-meta">No products matched your search or filter.</td></tr>';

		$('products-pager').innerHTML =
			'<span class="pt-table-meta">Page ' + state.prodPage + ' of ' + totalPages + '</span>' +
			'<div class="pt-row-actions">' +
			'  <button type="button" class="pt-btn pt-btn--ghost pt-btn--sm" id="prod-prev-btn"' + (state.prodPage <= 1 ? ' disabled' : '') + '>&larr; Prev</button>' +
			'  <button type="button" class="pt-btn pt-btn--ghost pt-btn--sm" id="prod-next-btn"' + (state.prodPage >= totalPages ? ' disabled' : '') + '>Next &rarr;</button>' +
			'</div>';
	}

	function getLinkedProductCount(categoryId) {
		return state.products.filter(function (p) {
			return (p.categories || []).some(function (c) { return Number(c.id) === Number(categoryId); });
		}).length;
	}

	function renderCategories() {
		var q = ($('cats-search').value || '').trim().toLowerCase();
		var byId = {};
		state.categories.forEach(function (c) { byId[c.id] = c; });

		var filtered = state.categories.filter(function (c) {
			if (!q) { return true; }
			return (c.name + ' ' + c.slug).toLowerCase().indexOf(q) !== -1;
		});

		$('cats-table-body').innerHTML = filtered.map(function (c) {
			var parentName = c.parent_id && byId[c.parent_id] ? byId[c.parent_id].name : 'Top-level';
			var linkedCount = getLinkedProductCount(c.id);
			return '<tr>' +
				'<td data-label="Name"><strong>' + escapeHtml(c.name) + '</strong></td>' +
				'<td data-label="Slug"><code>' + escapeHtml(c.slug) + '</code></td>' +
				'<td data-label="Parent">' + escapeHtml(parentName) + '</td>' +
				'<td data-label="Linked Products">' + linkedCount + ' in catalog (' + (c.product_count || 0) + ' shown)</td>' +
				'<td data-label="Description" style="max-width:240px;">' + escapeHtml((c.description || '—').slice(0, 70)) + '</td>' +
				'<td data-label="Actions"><div class="pt-row-actions">' +
				'  <button type="button" class="pt-btn pt-btn--ghost pt-btn--sm" data-assign-cat="' + c.id + '">Assign Products</button>' +
				'  <button type="button" class="pt-btn pt-btn--ghost pt-btn--sm" data-edit-cat="' + c.id + '">Edit</button>' +
				'  <button type="button" class="pt-btn pt-btn--danger pt-btn--sm" data-del-cat="' + c.id + '">Delete</button>' +
				'</div></td>' +
				'</tr>';
		}).join('');
	}

	function renderProjects() {
		var q = ($('projects-search').value || '').trim().toLowerCase();
		var st = $('projects-status-filter').value;
		var filtered = state.projects.filter(function (p) {
			if (st && p.status !== st) { return false; }
			if (!q) { return true; }
			return (p.title + ' ' + p.category + ' ' + p.location).toLowerCase().indexOf(q) !== -1;
		});

		$('projects-table-body').innerHTML = filtered.length
			? filtered.map(function (p) {
				var statusBadge = p.status === 'published'
					? '<span class="pt-pill pt-pill--success">Published</span>'
					: '<span class="pt-pill pt-pill--muted">Draft</span>';
				return '<tr>' +
					'<td data-label="Project"><div class="pt-prod-cell"><img class="pt-prod-thumb" src="' + escapeHtml(p.image_url || 'assets/images/site-icon-100.png') + '" alt="" onerror="this.src=\'assets/images/site-icon-100.png\'"><div><span class="pt-prod-title">' + escapeHtml(p.title) + '</span><span class="pt-prod-sub">' + escapeHtml((p.description || '').slice(0, 60)) + '</span></div></div></td>' +
					'<td data-label="Category">' + escapeHtml(p.category) + '</td>' +
					'<td data-label="Location">' + escapeHtml(p.location) + '</td>' +
					'<td data-label="Status">' + statusBadge + '</td>' +
					'<td data-label="Actions"><div class="pt-row-actions">' +
					'  <button type="button" class="pt-btn pt-btn--ghost pt-btn--sm" data-edit-proj="' + p.id + '">Edit</button>' +
					'  <button type="button" class="pt-btn pt-btn--danger pt-btn--sm" data-del-proj="' + p.id + '">Delete</button>' +
					'</div></td>' +
					'</tr>';
			}).join('')
			: '<tr><td colspan="5"><div class="pt-empty-state"><strong>No projects added yet</strong><p>Click "+ Add Project" above to publish showroom interior or custom residential furnishing projects.</p></div></td></tr>';
	}

	function renderServices() {
		var q = ($('services-search').value || '').trim().toLowerCase();
		var st = $('services-status-filter').value;
		var filtered = state.services.filter(function (s) {
			if (st && s.status !== st) { return false; }
			if (!q) { return true; }
			return (s.title + ' ' + s.category + ' ' + s.description).toLowerCase().indexOf(q) !== -1;
		});

		$('services-table-body').innerHTML = filtered.length
			? filtered.map(function (s) {
				var statusBadge = s.status === 'published'
					? '<span class="pt-pill pt-pill--success">Published</span>'
					: '<span class="pt-pill pt-pill--muted">Draft</span>';
				return '<tr>' +
					'<td data-label="Service"><div class="pt-prod-cell"><img class="pt-prod-thumb" src="' + escapeHtml(s.image_url || 'assets/images/site-icon-100.png') + '" alt="" onerror="this.src=\'assets/images/site-icon-100.png\'"><div><span class="pt-prod-title">' + escapeHtml(s.title) + '</span></div></div></td>' +
					'<td data-label="Category">' + escapeHtml(s.category) + '</td>' +
					'<td data-label="Description" style="max-width:300px;">' + escapeHtml((s.description || '').slice(0, 90)) + '</td>' +
					'<td data-label="Status">' + statusBadge + '</td>' +
					'<td data-label="Actions"><div class="pt-row-actions">' +
					'  <button type="button" class="pt-btn pt-btn--ghost pt-btn--sm" data-edit-srv="' + s.id + '">Edit</button>' +
					'  <button type="button" class="pt-btn pt-btn--danger pt-btn--sm" data-del-srv="' + s.id + '">Delete</button>' +
					'</div></td>' +
					'</tr>';
			}).join('')
			: '<tr><td colspan="5"><div class="pt-empty-state"><strong>No services found</strong><p>Add delivery or showroom services using "+ Add Service".</p></div></td></tr>';
	}

	function renderOrders() {
		var q = ($('orders-search').value || '').trim().toLowerCase();
		var statusFilter = $('orders-status-filter').value;
		var filtered = state.orders.filter(function (o) {
			if (statusFilter && o.status !== statusFilter) { return false; }
			if (!q) { return true; }
			var hay = (o.order_number + ' ' + o.customer_name + ' ' + o.phone + ' ' + o.city + ' ' + o.address).toLowerCase();
			return hay.indexOf(q) !== -1;
		});

		var statuses = ['Received', 'Confirmed', 'Processing', 'Shipped', 'Delivered', 'Cancelled'];
		$('orders-table-body').innerHTML = filtered.length
			? filtered.map(function (o) {
				var itemCount = Array.isArray(o.items) ? o.items.reduce(function (s, it) { return s + (Number(it.qty) || 1); }, 0) : 0;
				var statusOpts = statuses.map(function (s) {
					return '<option value="' + s + '"' + (o.status === s ? ' selected' : '') + '>' + s + '</option>';
				}).join('');
				return '<tr>' +
					'<td data-label="Order #"><strong>' + escapeHtml(o.order_number) + '</strong></td>' +
					'<td data-label="Date">' + escapeHtml(formatDate(o.created_at)) + '</td>' +
					'<td data-label="Customer"><strong>' + escapeHtml(o.customer_name) + '</strong><span class="pt-prod-sub">' + escapeHtml(o.phone) + '</span></td>' +
					'<td data-label="City">' + escapeHtml(o.city) + '</td>' +
					'<td data-label="Items">' + itemCount + ' pcs</td>' +
					'<td data-label="Payment">' + escapeHtml(o.payment_label || o.payment_method) + '</td>' +
					'<td data-label="Total"><strong>' + formatPrice(o.total) + '</strong></td>' +
					'<td data-label="Status"><select class="pt-status-select" data-order-status="' + o.id + '">' + statusOpts + '</select></td>' +
					'<td data-label="Actions"><div class="pt-row-actions">' +
					'  <button type="button" class="pt-btn pt-btn--ghost pt-btn--sm" data-view-order="' + o.id + '">View</button>' +
					'  <button type="button" class="pt-btn pt-btn--danger pt-btn--sm" data-del-order="' + o.id + '">Delete</button>' +
					'</div></td>' +
					'</tr>';
			}).join('')
			: '<tr><td colspan="9"><div class="pt-empty-state"><strong>No orders yet</strong><p>Orders submitted on <code>checkout.html</code> will appear here immediately.</p></div></td></tr>';
	}

	function renderEnquiries() {
		var q = ($('enq-search').value || '').trim().toLowerCase();
		var st = $('enq-status-filter').value;
		var filtered = state.enquiries.filter(function (e) {
			var cur = e.status || 'New';
			if (st && cur !== st) { return false; }
			if (!q) { return true; }
			var hay = ((e.customer_name || '') + ' ' + e.phone + ' ' + (e.email || '') + ' ' + (e.city || '') + ' ' + e.product_name + ' ' + (e.message || '')).toLowerCase();
			return hay.indexOf(q) !== -1;
		});

		$('enq-table-body').innerHTML = filtered.length
			? filtered.map(function (e) {
				var cur = e.status || 'New';
				var badge = cur === 'New'
					? '<span class="pt-pill pt-pill--unread">Unread</span>'
					: (cur === 'Resolved' ? '<span class="pt-pill pt-pill--success">Resolved</span>' : '<span class="pt-pill">Read</span>');
				var senderMeta = [e.email || e.phone, e.city || ''].filter(Boolean).join(' · ');
				return '<tr' + (cur === 'New' ? ' class="pt-row--unread"' : '') + '>' +
					'<td data-label="Sender"><strong>' + escapeHtml(e.customer_name || 'Guest') + '</strong><span class="pt-prod-sub">' + escapeHtml(senderMeta) + '</span></td>' +
					'<td data-label="Product / Subject">' + escapeHtml(e.product_name) + '</td>' +
					'<td data-label="Message" style="max-width:260px;" title="' + escapeHtml(e.message || '') + '">' + escapeHtml((e.message || '—').slice(0, 75)) + '</td>' +
					'<td data-label="Received">' + escapeHtml(formatDate(e.created_at)) + '</td>' +
					'<td data-label="Status">' + badge + '</td>' +
					'<td data-label="Actions"><div class="pt-row-actions">' +
					'  <button type="button" class="pt-btn pt-btn--ghost pt-btn--sm" data-open-msg="' + e.id + '">Read</button>' +
					(cur === 'New' ? '  <button type="button" class="pt-btn pt-btn--ghost pt-btn--sm" data-mark-read="' + e.id + '">Mark Read</button>' : '') +
					'  <button type="button" class="pt-btn pt-btn--danger pt-btn--sm" data-del-enq="' + e.id + '">Delete</button>' +
					'</div></td>' +
					'</tr>';
			}).join('')
			: '<tr><td colspan="6"><div class="pt-empty-state"><strong>No customer messages found</strong><p>Product enquiries submitted via <code>product.html</code> are stored in <code>public.enquiries</code>.</p></div></td></tr>';
	}

	function renderPages() {
		$('pages-table-body').innerHTML = state.pages.map(function (pg) {
			return '<tr>' +
				'<td><code>' + escapeHtml(pg.slug) + '</code></td>' +
				'<td><strong>' + escapeHtml(pg.title) + '</strong></td>' +
				'<td>' + escapeHtml(formatDate(pg.updated_at)) + '</td>' +
				'<td><div class="pt-row-actions">' +
				'  <a class="pt-btn pt-btn--ghost pt-btn--sm" href="page.html?page=' + encodeURIComponent(pg.slug) + '" target="_blank" rel="noopener">Preview &#8599;</a>' +
				'  <button type="button" class="pt-btn pt-btn--ghost pt-btn--sm" data-edit-page="' + escapeHtml(pg.slug) + '">Edit</button>' +
				'</div></td>' +
				'</tr>';
		}).join('');
	}

	function renderMediaLibrary() {
		var q = ($('media-search').value || '').trim().toLowerCase();
		var filtered = state.mediaFiles.filter(function (f) {
			return !q || f.name.toLowerCase().indexOf(q) !== -1;
		});

		$('media-grid').innerHTML = filtered.length
			? filtered.map(function (f) {
				var publicUrl = SUPABASE_URL + '/storage/v1/object/public/product-images/' + encodeURIComponent(f.name);
				var meta = f.metadata || {};
				var mime = meta.mimetype || 'image';
				var size = meta.size ? formatBytes(meta.size) : '';
				return '<article class="pt-media-card">' +
					'  <img class="pt-media-card__thumb" src="' + escapeHtml(publicUrl) + '" alt="' + escapeHtml(f.name) + '" data-preview-media="' + escapeHtml(publicUrl) + '" data-preview-name="' + escapeHtml(f.name) + '">' +
					'  <div class="pt-media-card__body">' +
					'    <span class="pt-media-card__name" title="' + escapeHtml(f.name) + '">' + escapeHtml(f.name) + '</span>' +
					'    <span class="pt-media-card__meta">' + escapeHtml(mime) + (size ? ' &middot; ' + size : '') + ' &middot; ' + escapeHtml(formatDate(f.created_at)) + '</span>' +
					'    <div class="pt-media-card__actions">' +
					'      <button type="button" class="pt-btn pt-btn--ghost pt-btn--sm" data-copy-url="' + escapeHtml(publicUrl) + '">Copy URL</button>' +
					'      <button type="button" class="pt-btn pt-btn--danger pt-btn--sm" data-del-media="' + escapeHtml(f.name) + '">Delete</button>' +
					'    </div>' +
					'  </div>' +
					'</article>';
			}).join('')
			: '<div class="pt-empty-state" style="grid-column:1/-1;"><strong>No uploaded media in Supabase Storage yet</strong><p>Upload product or showroom images using "+ Upload Image" above. Existing bundled product assets remain stored in <code>assets/uploads/</code>.</p></div>';
	}

	function renderUsers() {
		$('users-table-body').innerHTML = state.admins.map(function (a) {
			return '<tr>' +
				'<td><strong>' + escapeHtml(a.email) + '</strong></td>' +
				'<td><code>' + escapeHtml(a.user_id) + '</code></td>' +
				'<td><span class="pt-pill pt-pill--success">Administrator</span></td>' +
				'<td>' + escapeHtml(formatDate(a.created_at)) + '</td>' +
				'</tr>';
		}).join('');
	}

	/* -------------------------------------------------------- Modals */

	function renderCatPicker(selectedIds) {
		var selectedMap = {};
		(selectedIds || []).forEach(function (id) { selectedMap[Number(id)] = true; });
		var q = ($('prod-cat-search').value || '').trim().toLowerCase();
		var sorted = state.categories.slice().sort(function (a, b) { return a.name.localeCompare(b.name); });
		$('prod-cat-picker').innerHTML = sorted
			.filter(function (c) { return !q || c.name.toLowerCase().indexOf(q) !== -1; })
			.map(function (c) {
				var checked = selectedMap[Number(c.id)] ? ' checked' : '';
				return '<label class="pt-cat-opt"><input type="checkbox" name="prod-cat-ids" value="' + c.id + '"' + checked + '> <span>' + escapeHtml(c.name) + '</span></label>';
			}).join('');
	}

	function openProductModal(product) {
		var p = product || null;
		$('pt-prod-modal-title').textContent = p ? ('Edit: ' + p.name) : 'Add Product';
		$('prod-id').value = p ? String(p.id) : '';
		$('prod-name').value = p ? p.name : '';
		$('prod-slug').value = p ? p.slug : '';
		$('prod-sku').value = p ? (p.sku || '') : '';
		$('prod-regular-price').value = p ? String(p.regular_price || p.price || 0) : '';
		$('prod-sale-price').value = p && p.on_sale ? String(p.sale_price || p.price || '') : '';
		$('prod-on-sale').checked = Boolean(p && p.on_sale);
		$('prod-active').checked = p ? (p.is_active !== false) : true;
		$('prod-img-1').value = (p && p.images && p.images[0]) ? (p.images[0].src || p.images[0].thumb || '') : '';
		$('prod-img-2').value = (p && p.images && p.images[1]) ? (p.images[1].src || p.images[1].thumb || '') : '';
		syncImagePreview('prod-img-1', 'prod-preview-1');
		syncImagePreview('prod-img-2', 'prod-preview-2');
		$('prod-short-desc').value = p ? (p.short_description || '') : '';
		$('prod-full-desc').value = p ? (p.description || '') : '';
		$('prod-cat-search').value = '';
		renderCatPicker(p ? (p.categories || []).map(function (c) { return c.id; }) : []);
		$('pt-product-modal').showModal();
	}

	function openCategoryModal(cat) {
		$('pt-cat-modal-title').textContent = cat ? ('Edit Category: ' + cat.name) : 'Add Category';
		$('cat-id').value = cat ? String(cat.id) : '';
		$('cat-name').value = cat ? cat.name : '';
		$('cat-slug').value = cat ? cat.slug : '';
		$('cat-parent').value = cat && cat.parent_id ? String(cat.parent_id) : '';
		$('cat-count').value = cat ? String(cat.product_count || 0) : '0';
		$('cat-banner').value = cat ? (cat.banner_img || '') : '';
		$('cat-desc').value = cat ? (cat.description || '') : '';
		$('pt-category-modal').showModal();
	}

	function renderAssignList(catId) {
		var q = ($('assign-prod-search').value || '').trim().toLowerCase();
		var list = state.products.filter(function (p) {
			return !q || (p.name + ' ' + (p.sku || '')).toLowerCase().indexOf(q) !== -1;
		}).slice(0, 100);
		$('assign-prod-list').innerHTML = list.map(function (p) {
			var checked = (p.categories || []).some(function (c) { return Number(c.id) === Number(catId); }) ? ' checked' : '';
			return '<label class="pt-cat-opt"><input type="checkbox" name="assign-prod-ids" value="' + p.id + '"' + checked + '> <span>' + escapeHtml(p.name) + '</span></label>';
		}).join('');
	}

	function openAssignModal(cat) {
		$('pt-cat-assign-title').textContent = 'Assign Products to "' + cat.name + '"';
		$('assign-cat-id').value = String(cat.id);
		$('assign-prod-search').value = '';
		renderAssignList(cat.id);
		$('pt-cat-assign-modal').showModal();
	}

	function openProjectModal(proj) {
		$('pt-proj-modal-title').textContent = proj ? ('Edit Project: ' + proj.title) : 'Add Project';
		$('proj-id').value = proj ? String(proj.id) : '';
		$('proj-title').value = proj ? proj.title : '';
		$('proj-category').value = proj ? proj.category : '';
		$('proj-location').value = proj ? (proj.location || 'Lahore') : 'Lahore';
		$('proj-status').value = proj ? proj.status : 'published';
		$('proj-image').value = proj ? (proj.image_url || '') : '';
		syncImagePreview('proj-image', 'proj-preview');
		$('proj-desc').value = proj ? (proj.description || '') : '';
		$('pt-project-modal').showModal();
	}

	function openServiceModal(srv) {
		$('pt-srv-modal-title').textContent = srv ? ('Edit Service: ' + srv.title) : 'Add Service';
		$('srv-id').value = srv ? String(srv.id) : '';
		$('srv-title').value = srv ? srv.title : '';
		$('srv-category').value = srv ? srv.category : '';
		$('srv-status').value = srv ? srv.status : 'published';
		$('srv-image').value = srv ? (srv.image_url || '') : '';
		syncImagePreview('srv-image', 'srv-preview');
		$('srv-desc').value = srv ? (srv.description || '') : '';
		$('pt-service-modal').showModal();
	}

	async function openMessageModal(msg) {
		var curStatus = msg.status || 'New';
		var waNum = normalizeWaPhone(msg.phone);
		var waLink = waNum
			? 'https://wa.me/' + waNum + '?text=' + encodeURIComponent('Assalam-o-Alaikum ' + (msg.customer_name || '') + ', Pak Tameer responding to your enquiry regarding ' + msg.product_name)
			: '';

		$('pt-msg-modal-title').textContent = 'Enquiry from ' + (msg.customer_name || 'Customer');
		$('pt-msg-modal-body').innerHTML =
			'<div class="pt-order-summary-grid">' +
			'  <div><strong>Sender:</strong><br>' + escapeHtml(msg.customer_name || 'Guest') + '</div>' +
			'  <div><strong>Received:</strong><br>' + escapeHtml(formatDateTime(msg.created_at)) + '</div>' +
			'  <div><strong>Mobile:</strong><br>' + escapeHtml(msg.phone || '—') + '</div>' +
			'  <div><strong>Email:</strong><br>' + escapeHtml(msg.email || '—') + '</div>' +
			'  <div><strong>City:</strong><br>' + escapeHtml(msg.city || '—') + '</div>' +
			'  <div><strong>Product / Subject:</strong><br>' + escapeHtml(msg.product_name) + '</div>' +
			'  <div class="pt-field--full"><strong>Message:</strong><br>' + escapeHtml(msg.message || '—') + '</div>' +
			'</div>' +
			'<div class="pt-modal__foot">' +
			(waLink ? '<a class="pt-btn pt-btn--ghost" href="' + waLink + '" target="_blank" rel="noopener">Reply on WhatsApp</a>' : '') +
			'  <button type="button" class="pt-btn pt-btn--ghost" id="msg-resolve-btn" data-id="' + msg.id + '">Mark Resolved</button>' +
			'  <button type="button" class="pt-btn" data-close-modal>Close</button>' +
			'</div>';
		$('pt-msg-modal').showModal();

		if (curStatus === 'New') {
			await updateEnquiryStatus(msg.id, 'Contacted');
		}
	}

	function openOrderModal(order) {
		var itemsHtml = Array.isArray(order.items) && order.items.length
			? order.items.map(function (it) {
				var lineTotal = (Number(it.price) || 0) * (Number(it.qty) || 1);
				return '<tr><td>' + escapeHtml(it.name) + '</td><td>' + (Number(it.qty) || 1) + '</td><td>' + formatPrice(it.price) + '</td><td><strong>' + formatPrice(lineTotal) + '</strong></td></tr>';
			}).join('')
			: '<tr><td colspan="4">No itemized data</td></tr>';

		var waNum = normalizeWaPhone(order.phone);
		var waMsg = 'Assalam-o-Alaikum ' + order.customer_name + ', Pak Tameer Lahore confirming your order ' + order.order_number + ' (' + formatPrice(order.total) + ').';
		$('pt-order-modal-title').textContent = 'Order ' + order.order_number;
		$('pt-order-detail-body').innerHTML =
			'<div class="pt-order-summary-grid">' +
			'  <div><strong>Customer:</strong><br>' + escapeHtml(order.customer_name) + '</div>' +
			'  <div><strong>Phone:</strong><br>' + escapeHtml(order.phone || '—') + '</div>' +
			'  <div><strong>Email:</strong><br>' + escapeHtml(order.email || '—') + '</div>' +
			'  <div><strong>City:</strong><br>' + escapeHtml(order.city) + '</div>' +
			'  <div class="pt-field--full"><strong>Address:</strong><br>' + escapeHtml(order.address || '—') + '</div>' +
			(order.order_notes ? '<div class="pt-field--full"><strong>Notes:</strong><br>' + escapeHtml(order.order_notes) + '</div>' : '') +
			'  <div><strong>Payment:</strong><br>' + escapeHtml(order.payment_label || order.payment_method) + '</div>' +
			'  <div><strong>Status:</strong><br>' + escapeHtml(order.status) + '</div>' +
			'</div>' +
			'<table class="pt-table"><thead><tr><th>Item</th><th>Qty</th><th>Unit</th><th>Total</th></tr></thead><tbody>' + itemsHtml + '</tbody>' +
			'<tfoot><tr><td colspan="3">Subtotal</td><td>' + formatPrice(order.subtotal) + '</td></tr>' +
			'<tr><td colspan="3">Shipping</td><td>' + formatPrice(order.shipping_fee) + '</td></tr>' +
			'<tr><td colspan="3"><strong>Grand Total</strong></td><td><strong>' + formatPrice(order.total) + '</strong></td></tr></tfoot></table>' +
			'<div class="pt-modal__foot">' +
			(waNum ? '<a class="pt-btn pt-btn--ghost" href="https://wa.me/' + waNum + '?text=' + encodeURIComponent(waMsg) + '" target="_blank" rel="noopener">WhatsApp Customer</a>' : '') +
			'  <button type="button" class="pt-btn" data-close-modal>Close</button>' +
			'</div>';
		$('pt-order-modal').showModal();
	}

	function openPageModal(pg) {
		$('pt-page-modal-title').textContent = 'Edit Page: ' + pg.title;
		$('page-slug').value = pg.slug;
		$('page-title').value = pg.title;
		$('page-html').value = pg.html || '';
		$('pt-page-modal').showModal();
	}

	function switchView(viewName) {
		state.activeView = viewName;
		var labels = {
			overview: 'Dashboard',
			content: 'Content Management',
			products: 'Products',
			categories: 'Categories',
			projects: 'Projects',
			services: 'Services',
			orders: 'Orders',
			enquiries: 'Customer Messages',
			media: 'Media Library',
			settings: 'Website Settings',
			users: 'Users'
		};
		$('pt-view-crumb').textContent = labels[viewName] || 'Dashboard';

		document.querySelectorAll('.pt-view').forEach(function (el) {
			el.hidden = el.id !== ('view-' + viewName);
		});
		document.querySelectorAll('.pt-navlink').forEach(function (btn) {
			btn.classList.toggle('is-active', btn.getAttribute('data-view') === viewName);
		});
		$('pt-admin-sidebar').classList.remove('is-open');
		$('pt-sidebar-scrim').hidden = true;
		$('pt-notif-menu').hidden = true;
		$('pt-profile-menu').hidden = true;
	}

	async function updateEnquiryStatus(id, nextStatus) {
		await apiFetch('enquiries?id=eq.' + encodeURIComponent(id), {
			method: 'PATCH',
			headers: { 'Content-Type': 'application/json', 'Prefer': 'return=minimal' },
			body: JSON.stringify({ status: nextStatus })
		});
		state.enquiries.forEach(function (eq) {
			if (String(eq.id) === String(id)) { eq.status = nextStatus; }
		});
		renderNavBadges();
		renderNotifications();
		renderOverview();
		renderEnquiries();
	}

	/* -------------------------------------------------------- Auth & Boot */

	async function enterDashboard() {
		$('pt-admin-auth').hidden = true;
		$('pt-admin-app').hidden = false;
		var email = (state.session && state.session.user && state.session.user.email) || 'Admin';
		var initials = email.slice(0, 2).toUpperCase();
		$('pt-admin-email').textContent = email;
		$('pt-topbar-email').textContent = email.split('@')[0];
		$('pt-avatar-initials').textContent = initials;
		if ($('pt-sidebar-avatar')) {
			$('pt-sidebar-avatar').textContent = initials;
		}
		await loadAllData();
	}

	async function logoutSession() {
		var token = state.session && state.session.access_token;
		if (token) {
			try {
				await fetch(SUPABASE_URL + '/auth/v1/logout', {
					method: 'POST',
					headers: {
						'apikey': SUPABASE_PUBLISHABLE_KEY,
						'Authorization': 'Bearer ' + token
					}
				});
			} catch (e) { /* best-effort token revocation */ }
		}
		enterAuthGate('Logged out safely.');
	}

	function enterAuthGate(errorMsg) {
		saveSession(null);
		state.categories = [];
		state.products = [];
		state.orders = [];
		state.enquiries = [];
		state.pages = [];
		state.projects = [];
		state.services = [];
		state.settings = null;
		state.activityLogs = [];
		state.pageViews = [];
		state.admins = [];
		state.mediaFiles = [];
		$('pt-admin-app').hidden = true;
		$('pt-admin-auth').hidden = false;
		if (errorMsg) { showAuthAlert(errorMsg, true); }
	}

	async function bootstrapAuth() {
		var saved = loadSavedSession();
		if (saved && saved.access_token) {
			state.session = saved;
			try {
				if (await verifyAdminAccess()) {
					await enterDashboard();
					return;
				}
				enterAuthGate('This account is not listed as an authorized administrator in public.admin_users.');
				return;
			} catch (err) {
				enterAuthGate('');
				return;
			}
		}
		enterAuthGate('');
	}

	document.querySelectorAll('[data-auth-mode]').forEach(function (tab) {
		tab.addEventListener('click', function () {
			state.authMode = tab.getAttribute('data-auth-mode');
			document.querySelectorAll('[data-auth-mode]').forEach(function (other) {
				var act = other === tab;
				other.classList.toggle('is-active', act);
				other.setAttribute('aria-selected', act ? 'true' : 'false');
			});
			var isSignup = state.authMode === 'signup';
			$('pt-auth-heading').textContent = isSignup ? 'First-time administrator setup' : 'Administrator sign in';
			$('pt-auth-hint').hidden = !isSignup;
			$('pt-auth-submit').textContent = isSignup ? 'Create Admin Account' : 'Sign In';
			showAuthAlert('', false);
		});
	});

	$('pt-auth-form').addEventListener('submit', async function (e) {
		e.preventDefault();
		var email = $('pt-auth-email').value.trim();
		var password = $('pt-auth-password').value;
		var btn = $('pt-auth-submit');
		btn.disabled = true;
		showAuthAlert('', false);

		try {
			if (state.authMode === 'signup') {
				var signupRes = await authRequest('signup', { email: email, password: password });
				if (signupRes && signupRes.access_token) {
					saveSession({
						access_token: signupRes.access_token,
						refresh_token: signupRes.refresh_token,
						expires_at: signupRes.expires_at || (Math.floor(Date.now() / 1000) + (signupRes.expires_in || 3600)),
						user: signupRes.user
					});
					if (await verifyAdminAccess()) {
						await enterDashboard();
						showToast('Administrator account created and verified.');
						return;
					}
					enterAuthGate('Account created, but an administrator already exists.');
					return;
				}
				showAuthAlert('Account created. Confirm your email inbox, then sign in.', false);
			} else {
				var loginRes = await authRequest('token?grant_type=password', { email: email, password: password });
				saveSession({
					access_token: loginRes.access_token,
					refresh_token: loginRes.refresh_token,
					expires_at: loginRes.expires_at || (Math.floor(Date.now() / 1000) + (loginRes.expires_in || 3600)),
					user: loginRes.user
				});
				if (await verifyAdminAccess()) {
					await enterDashboard();
					return;
				}
				enterAuthGate('Access denied: not an administrator in public.admin_users.');
			}
		} catch (err) {
			showAuthAlert(err && err.message ? err.message : 'Authentication failed.', true);
		} finally {
			btn.disabled = false;
		}
	});

	$('pt-admin-logout').addEventListener('click', logoutSession);
	$('pt-topbar-logout').addEventListener('click', logoutSession);

	/* -------------------------------------------------------- UI Events */

	$('pt-collapse-btn').addEventListener('click', function () {
		$('pt-admin-app').classList.toggle('is-collapsed');
	});
	$('pt-sidebar-toggle').addEventListener('click', function () {
		var open = $('pt-admin-sidebar').classList.toggle('is-open');
		$('pt-sidebar-scrim').hidden = !open;
	});
	$('pt-sidebar-scrim').addEventListener('click', function () {
		$('pt-admin-sidebar').classList.remove('is-open');
		$('pt-sidebar-scrim').hidden = true;
	});

	$('pt-notif-btn').addEventListener('click', function (e) {
		e.stopPropagation();
		$('pt-profile-menu').hidden = true;
		var open = $('pt-notif-menu').hidden;
		$('pt-notif-menu').hidden = !open;
		$('pt-notif-btn').setAttribute('aria-expanded', open ? 'true' : 'false');
	});
	$('pt-profile-btn').addEventListener('click', function (e) {
		e.stopPropagation();
		$('pt-notif-menu').hidden = true;
		var open = $('pt-profile-menu').hidden;
		$('pt-profile-menu').hidden = !open;
		$('pt-profile-btn').setAttribute('aria-expanded', open ? 'true' : 'false');
	});

	document.querySelectorAll('.pt-navlink').forEach(function (btn) {
		btn.addEventListener('click', function () { switchView(btn.getAttribute('data-view')); });
	});

	$('pt-date-range').addEventListener('change', function () {
		state.dateRange = $('pt-date-range').value;
		document.querySelectorAll('[data-date-pill]').forEach(function (pill) {
			pill.classList.toggle('is-active', pill.getAttribute('data-date-pill') === state.dateRange);
		});
		renderOverview();
	});

	document.querySelectorAll('[data-date-pill]').forEach(function (pill) {
		pill.addEventListener('click', function () {
			var val = pill.getAttribute('data-date-pill') || '30';
			state.dateRange = val;
			$('pt-date-range').value = val;
			document.querySelectorAll('[data-date-pill]').forEach(function (other) {
				other.classList.toggle('is-active', other === pill);
			});
			renderOverview();
		});
	});

	if ($('pt-auth-eye')) {
		$('pt-auth-eye').addEventListener('click', function () {
			var pw = $('pt-auth-password');
			var show = pw.type === 'password';
			pw.type = show ? 'text' : 'password';
			$('pt-auth-eye').setAttribute('aria-pressed', show ? 'true' : 'false');
			$('pt-auth-eye').setAttribute('aria-label', show ? 'Hide password' : 'Show password');
		});
	}

	document.querySelectorAll('[data-chart-mode]').forEach(function (btn) {
		btn.addEventListener('click', function () {
			state.chartMode = btn.getAttribute('data-chart-mode') || 'traffic';
			document.querySelectorAll('[data-chart-mode]').forEach(function (other) {
				other.classList.toggle('is-active', other === btn);
			});
			renderAnalyticsChart();
		});
	});

	$('pt-global-search-form').addEventListener('submit', function (e) {
		e.preventDefault();
		var q = ($('pt-global-search').value || '').trim();
		if (!q) { return; }
		if (/^pt-/i.test(q)) {
			$('orders-search').value = q;
			switchView('orders');
			renderOrders();
		} else {
			$('products-search').value = q;
			state.prodPage = 1;
			switchView('products');
			renderProducts();
		}
	});

	$('pt-refresh-btn').addEventListener('click', loadAllData);
	$('pt-qa-add-product').addEventListener('click', function () { openProductModal(null); });
	if ($('pt-qa-tile-product')) {
		$('pt-qa-tile-product').addEventListener('click', function () { openProductModal(null); });
	}
	$('products-add-btn').addEventListener('click', function () { openProductModal(null); });
	$('cats-add-btn').addEventListener('click', function () { openCategoryModal(null); });
	$('projects-add-btn').addEventListener('click', function () { openProjectModal(null); });
	$('services-add-btn').addEventListener('click', function () { openServiceModal(null); });
	$('media-refresh-btn').addEventListener('click', async function () {
		state.mediaFiles = await listStorageMedia();
		renderMediaLibrary();
		showToast('Media library refreshed.');
	});

	$('orders-search').addEventListener('input', renderOrders);
	$('orders-status-filter').addEventListener('change', renderOrders);
	$('products-search').addEventListener('input', function () { state.prodPage = 1; renderProducts(); });
	$('products-cat-filter').addEventListener('change', function () { state.prodPage = 1; renderProducts(); });
	$('products-status-filter').addEventListener('change', function () { state.prodPage = 1; renderProducts(); });
	$('cats-search').addEventListener('input', renderCategories);
	$('projects-search').addEventListener('input', renderProjects);
	$('projects-status-filter').addEventListener('change', renderProjects);
	$('services-search').addEventListener('input', renderServices);
	$('services-status-filter').addEventListener('change', renderServices);
	$('enq-search').addEventListener('input', renderEnquiries);
	$('enq-status-filter').addEventListener('change', renderEnquiries);
	$('media-search').addEventListener('input', renderMediaLibrary);

	$('products-pager').addEventListener('click', function (e) {
		if (e.target.id === 'prod-prev-btn' && state.prodPage > 1) { state.prodPage--; renderProducts(); }
		else if (e.target.id === 'prod-next-btn') { state.prodPage++; renderProducts(); }
	});

	// Global delegation for buttons & popovers
	document.addEventListener('click', async function (e) {
		if (!e.target.closest('.pt-popover-wrap')) {
			$('pt-notif-menu').hidden = true;
			$('pt-profile-menu').hidden = true;
		}
		var jump = e.target.closest('[data-jump-view]');
		if (jump) { switchView(jump.getAttribute('data-jump-view')); return; }
		var closeModal = e.target.closest('[data-close-modal]');
		if (closeModal) {
			var dlg = closeModal.closest('dialog');
			if (dlg && dlg.close) { dlg.close(); }
			return;
		}

		// Product Edit/Delete
		var editProd = e.target.closest('[data-edit-prod]');
		if (editProd) {
			var p = state.products.find(function (x) { return String(x.id) === editProd.getAttribute('data-edit-prod'); });
			if (p) { openProductModal(p); }
			return;
		}
		var delProd = e.target.closest('[data-del-prod]');
		if (delProd) {
			var pid = delProd.getAttribute('data-del-prod');
			var targetProd = state.products.find(function (x) { return String(x.id) === pid; });
			openConfirm('Delete Product', 'Permanently delete "' + (targetProd ? targetProd.name : pid) + '" from Supabase?', 'Delete Product', async function () {
				await apiFetch('products?id=eq.' + encodeURIComponent(pid), { method: 'DELETE' });
				await logActivity('Deleted product', 'Products', targetProd ? targetProd.name : pid);
				clearStorefrontCache();
				await loadAllData();
				showToast('Product deleted.');
			});
			return;
		}

		// Category Assign/Edit/Safe Delete
		var assignCat = e.target.closest('[data-assign-cat]');
		if (assignCat) {
			var ac = state.categories.find(function (x) { return String(x.id) === assignCat.getAttribute('data-assign-cat'); });
			if (ac) { openAssignModal(ac); }
			return;
		}
		var editCat = e.target.closest('[data-edit-cat]');
		if (editCat) {
			var c = state.categories.find(function (x) { return String(x.id) === editCat.getAttribute('data-edit-cat'); });
			if (c) { openCategoryModal(c); }
			return;
		}
		var delCat = e.target.closest('[data-del-cat]');
		if (delCat) {
			var cid = delCat.getAttribute('data-del-cat');
			var targetCat = state.categories.find(function (x) { return String(x.id) === cid; });
			var assocCount = getLinkedProductCount(cid);
			var childCount = state.categories.filter(function (x) { return String(x.parent_id) === String(cid); }).length;
			var warnMsg = assocCount || childCount
				? 'Category "' + (targetCat ? targetCat.name : cid) + '" currently has ' + assocCount + ' associated product(s) and ' + childCount + ' subcategory(s). Deleting it will unlink those associations safely. Continue?'
				: 'Delete empty category "' + (targetCat ? targetCat.name : cid) + '"?';
			openConfirm('Delete Category', warnMsg, 'Delete Category', async function () {
				await apiFetch('categories?id=eq.' + encodeURIComponent(cid), { method: 'DELETE' });
				await logActivity('Deleted category', 'Categories', targetCat ? targetCat.name : cid);
				clearStorefrontCache();
				await loadAllData();
				showToast('Category deleted cleanly.');
			});
			return;
		}

		// Project Edit/Delete
		var editProj = e.target.closest('[data-edit-proj]');
		if (editProj) {
			var pr = state.projects.find(function (x) { return String(x.id) === editProj.getAttribute('data-edit-proj'); });
			if (pr) { openProjectModal(pr); }
			return;
		}
		var delProj = e.target.closest('[data-del-proj]');
		if (delProj) {
			var prid = delProj.getAttribute('data-del-proj');
			var tpr = state.projects.find(function (x) { return String(x.id) === prid; });
			openConfirm('Delete Project', 'Delete project "' + (tpr ? tpr.title : prid) + '"?', 'Delete Project', async function () {
				await apiFetch('projects?id=eq.' + encodeURIComponent(prid), { method: 'DELETE' });
				await logActivity('Deleted project', 'Projects', tpr ? tpr.title : prid);
				await loadAllData();
				showToast('Project deleted.');
			});
			return;
		}

		// Service Edit/Delete
		var editSrv = e.target.closest('[data-edit-srv]');
		if (editSrv) {
			var sv = state.services.find(function (x) { return String(x.id) === editSrv.getAttribute('data-edit-srv'); });
			if (sv) { openServiceModal(sv); }
			return;
		}
		var delSrv = e.target.closest('[data-del-srv]');
		if (delSrv) {
			var svid = delSrv.getAttribute('data-del-srv');
			var tsv = state.services.find(function (x) { return String(x.id) === svid; });
			openConfirm('Delete Service', 'Delete service "' + (tsv ? tsv.title : svid) + '"?', 'Delete Service', async function () {
				await apiFetch('services?id=eq.' + encodeURIComponent(svid), { method: 'DELETE' });
				await logActivity('Deleted service', 'Services', tsv ? tsv.title : svid);
				await loadAllData();
				showToast('Service deleted.');
			});
			return;
		}

		// Orders View/Delete
		var viewOrder = e.target.closest('[data-view-order]');
		if (viewOrder) {
			var ord = state.orders.find(function (x) { return String(x.id) === viewOrder.getAttribute('data-view-order'); });
			if (ord) { openOrderModal(ord); }
			return;
		}
		var delOrder = e.target.closest('[data-del-order]');
		if (delOrder) {
			var oid = delOrder.getAttribute('data-del-order');
			openConfirm('Delete Order', 'Delete this order record permanently?', 'Delete Order', async function () {
				await apiFetch('orders?id=eq.' + encodeURIComponent(oid), { method: 'DELETE' });
				await logActivity('Deleted order', 'Orders', '#' + oid);
				await loadAllData();
				showToast('Order deleted.');
			});
			return;
		}

		// Customer Messages Open / Mark Read / Resolve / Delete
		var openMsg = e.target.closest('[data-open-msg]');
		if (openMsg) {
			var msg = state.enquiries.find(function (x) { return String(x.id) === openMsg.getAttribute('data-open-msg'); });
			if (msg) { await openMessageModal(msg); }
			return;
		}
		var markRead = e.target.closest('[data-mark-read]');
		if (markRead) {
			await updateEnquiryStatus(markRead.getAttribute('data-mark-read'), 'Contacted');
			showToast('Message marked as read.');
			return;
		}
		if (e.target.id === 'msg-resolve-btn') {
			await updateEnquiryStatus(e.target.getAttribute('data-id'), 'Resolved');
			$('pt-msg-modal').close();
			showToast('Message marked resolved.');
			return;
		}
		var delEnq = e.target.closest('[data-del-enq]');
		if (delEnq) {
			var eid = delEnq.getAttribute('data-del-enq');
			openConfirm('Delete Message', 'Delete this customer message permanently?', 'Delete Message', async function () {
				await apiFetch('enquiries?id=eq.' + encodeURIComponent(eid), { method: 'DELETE' });
				await logActivity('Deleted enquiry', 'Messages', '#' + eid);
				await loadAllData();
				showToast('Message deleted.');
			});
			return;
		}

		// Media Preview / Copy URL / Delete
		var prevMedia = e.target.closest('[data-preview-media]');
		if (prevMedia) {
			var url = prevMedia.getAttribute('data-preview-media');
			$('pt-media-modal-title').textContent = prevMedia.getAttribute('data-preview-name') || 'Media Preview';
			$('pt-media-modal-body').innerHTML = '<img src="' + escapeHtml(url) + '" alt="" style="width:100%;border-radius:4px;border:1px solid var(--pt-line);"><p style="word-break:break-all;font-size:0.78rem;color:var(--pt-muted);">' + escapeHtml(url) + '</p>';
			$('pt-media-modal').showModal();
			return;
		}
		var copyBtn = e.target.closest('[data-copy-url]');
		if (copyBtn && navigator.clipboard) {
			await navigator.clipboard.writeText(copyBtn.getAttribute('data-copy-url'));
			showToast('Public image URL copied to clipboard.');
			return;
		}
		var delMedia = e.target.closest('[data-del-media]');
		if (delMedia) {
			var fname = delMedia.getAttribute('data-del-media');
			var pubUrl = SUPABASE_URL + '/storage/v1/object/public/product-images/' + encodeURIComponent(fname);
			var refs = [];
			state.products.forEach(function (p) {
				if ((p.images || []).some(function (im) { return im && (im.src === pubUrl || im.thumb === pubUrl || (im.src && im.src.indexOf(fname) !== -1)); })) {
					refs.push('Product: ' + p.name);
				}
			});
			state.categories.forEach(function (c) {
				if (c.banner_img && (c.banner_img === pubUrl || c.banner_img.indexOf(fname) !== -1)) { refs.push('Category: ' + c.name); }
			});
			state.projects.forEach(function (pr) {
				if (pr.image_url && (pr.image_url === pubUrl || pr.image_url.indexOf(fname) !== -1)) { refs.push('Project: ' + pr.title); }
			});
			state.services.forEach(function (sv) {
				if (sv.image_url && (sv.image_url === pubUrl || sv.image_url.indexOf(fname) !== -1)) { refs.push('Service: ' + sv.title); }
			});
			if (state.settings && state.settings.logo_url && (state.settings.logo_url === pubUrl || state.settings.logo_url.indexOf(fname) !== -1)) {
				refs.push('Website Logo');
			}
			var delMsg = refs.length
				? 'Warning: "' + fname + '" is currently referenced by ' + refs.length + ' item(s) (' + refs.slice(0, 3).join(', ') + (refs.length > 3 ? ', …' : '') + '). Deleting it will break those image URLs. Delete anyway?'
				: 'Remove "' + fname + '" permanently from Supabase Storage?';
			openConfirm('Delete Media File', delMsg, 'Delete File', async function () {
				await deleteStorageMedia(fname);
				await logActivity('Deleted media', 'Media Library', fname);
				state.mediaFiles = await listStorageMedia();
				renderMediaLibrary();
				showToast('Image deleted from Storage.');
			});
			return;
		}

		// Store Pages Edit
		var editPage = e.target.closest('[data-edit-page]');
		if (editPage) {
			var pg = state.pages.find(function (x) { return x.slug === editPage.getAttribute('data-edit-page'); });
			if (pg) { openPageModal(pg); }
		}
	});

	// Order status dropdown change
	document.addEventListener('change', async function (e) {
		var orderId = e.target.getAttribute('data-order-status');
		if (!orderId) { return; }
		var nextStatus = e.target.value;
		try {
			await apiFetch('orders?id=eq.' + encodeURIComponent(orderId), {
				method: 'PATCH',
				headers: { 'Content-Type': 'application/json', 'Prefer': 'return=minimal' },
				body: JSON.stringify({ status: nextStatus })
			});
			await logActivity('Updated order status to ' + nextStatus, 'Orders', '#' + orderId);
			await loadAllData();
			showToast('Order status updated to "' + nextStatus + '".');
		} catch (err) {
			showToast('Status update failed: ' + err.message, true);
		}
	});

	/* -------------------------------------------------------- Form Submissions */

	$('prod-name').addEventListener('input', function () { if (!$('prod-id').value) { $('prod-slug').value = slugify($('prod-name').value); } });
	$('cat-name').addEventListener('input', function () { if (!$('cat-id').value) { $('cat-slug').value = slugify($('cat-name').value); } });
	$('prod-cat-search').addEventListener('input', function () {
		var checked = Array.prototype.map.call(document.querySelectorAll('input[name="prod-cat-ids"]:checked'), function (el) { return Number(el.value); });
		renderCatPicker(checked);
	});
	$('assign-prod-search').addEventListener('input', function () { renderAssignList($('assign-cat-id').value); });

	async function handleFileInput(inputId, targetFieldId, previewId, reloadMedia) {
		var inp = $(inputId);
		if (!inp || !inp.files || !inp.files[0]) { return; }
		try {
			showToast('Uploading to Supabase Storage…');
			var publicUrl = await uploadStorageFile(inp.files[0]);
			if (targetFieldId) { $(targetFieldId).value = publicUrl; }
			if (previewId) { syncImagePreview(targetFieldId, previewId); }
			if (reloadMedia) {
				state.mediaFiles = await listStorageMedia();
				renderMediaLibrary();
			}
			showToast('Image uploaded to Supabase Storage.');
		} catch (err) {
			showToast(err && err.message ? err.message : 'Upload failed', true);
		} finally {
			inp.value = '';
		}
	}

	$('prod-img-1').addEventListener('input', function () { syncImagePreview('prod-img-1', 'prod-preview-1'); });
	$('prod-img-2').addEventListener('input', function () { syncImagePreview('prod-img-2', 'prod-preview-2'); });
	$('proj-image').addEventListener('input', function () { syncImagePreview('proj-image', 'proj-preview'); });
	$('srv-image').addEventListener('input', function () { syncImagePreview('srv-image', 'srv-preview'); });
	$('set-logo').addEventListener('input', function () { syncImagePreview('set-logo', 'set-logo-preview'); });

	$('prod-upload-1').addEventListener('change', function () { handleFileInput('prod-upload-1', 'prod-img-1', 'prod-preview-1', true); });
	$('prod-upload-2').addEventListener('change', function () { handleFileInput('prod-upload-2', 'prod-img-2', 'prod-preview-2', true); });
	$('proj-upload').addEventListener('change', function () { handleFileInput('proj-upload', 'proj-image', 'proj-preview', true); });
	$('srv-upload').addEventListener('change', function () { handleFileInput('srv-upload', 'srv-image', 'srv-preview', true); });
	$('set-logo-upload').addEventListener('change', function () { handleFileInput('set-logo-upload', 'set-logo', 'set-logo-preview', true); });
	$('media-upload-input').addEventListener('change', function () { handleFileInput('media-upload-input', null, null, true); });

	// Product Save
	$('pt-product-form').addEventListener('submit', async function (e) {
		e.preventDefault();
		var saveBtn = $('prod-save-btn');
		saveBtn.disabled = true;
		try {
			var existingId = $('prod-id').value ? Number($('prod-id').value) : null;
			var nextId = existingId || (Math.max.apply(null, state.products.map(function (p) { return Number(p.id) || 0; }).concat([22500])) + 1);
			var regPrice = Math.max(0, Math.round(Number($('prod-regular-price').value) || 0));
			var rawSale = $('prod-sale-price').value ? Math.max(0, Math.round(Number($('prod-sale-price').value))) : 0;
			var onSale = $('prod-on-sale').checked && rawSale > 0 && rawSale < regPrice;
			var price = onSale ? rawSale : regPrice;

			var images = [];
			if ($('prod-img-1').value.trim()) { images.push({ thumb: $('prod-img-1').value.trim(), src: $('prod-img-1').value.trim(), alt: '' }); }
			if ($('prod-img-2').value.trim()) { images.push({ thumb: $('prod-img-2').value.trim(), src: $('prod-img-2').value.trim(), alt: '' }); }

			var selectedCats = Array.prototype.map.call(document.querySelectorAll('input[name="prod-cat-ids"]:checked'), function (el) {
				var c = state.categories.find(function (item) { return Number(item.id) === Number(el.value); });
				return c ? { id: Number(c.id), name: c.name, slug: c.slug } : null;
			}).filter(Boolean);

			var payload = {
				id: nextId,
				name: $('prod-name').value.trim(),
				slug: $('prod-slug').value.trim() || slugify($('prod-name').value),
				sku: $('prod-sku').value.trim(),
				price: price,
				regular_price: regPrice,
				sale_price: onSale ? rawSale : regPrice,
				on_sale: onSale,
				short_description: $('prod-short-desc').value,
				description: $('prod-full-desc').value,
				images: images,
				categories: selectedCats,
				is_active: $('prod-active').checked
			};

			if (existingId) {
				await apiFetch('products?id=eq.' + existingId, {
					method: 'PATCH',
					headers: { 'Content-Type': 'application/json', 'Prefer': 'return=minimal' },
					body: JSON.stringify(payload)
				});
			} else {
				await apiFetch('products', {
					method: 'POST',
					headers: { 'Content-Type': 'application/json', 'Prefer': 'return=minimal' },
					body: JSON.stringify(payload)
				});
			}

			await apiFetch('product_categories?product_id=eq.' + nextId, { method: 'DELETE' });
			if (selectedCats.length) {
				await apiFetch('product_categories', {
					method: 'POST',
					headers: { 'Content-Type': 'application/json', 'Prefer': 'return=minimal' },
					body: JSON.stringify(selectedCats.map(function (c) { return { product_id: nextId, category_id: c.id }; }))
				});
			}

			await logActivity(existingId ? 'Updated product' : 'Added product', 'Products', payload.name);
			clearStorefrontCache();
			$('pt-product-modal').close();
			await loadAllData();
			showToast(existingId ? 'Product updated.' : 'Product created.');
		} catch (err) {
			showToast('Save failed: ' + err.message, true);
		} finally {
			saveBtn.disabled = false;
		}
	});

	// Category Save & Bulk Assign Save
	$('pt-category-form').addEventListener('submit', async function (e) {
		e.preventDefault();
		var saveBtn = $('cat-save-btn');
		saveBtn.disabled = true;
		try {
			var existingId = $('cat-id').value ? Number($('cat-id').value) : null;
			var nextId = existingId || (Math.max.apply(null, state.categories.map(function (c) { return Number(c.id) || 0; }).concat([300])) + 1);
			var payload = {
				id: nextId,
				name: $('cat-name').value.trim(),
				slug: $('cat-slug').value.trim() || slugify($('cat-name').value),
				parent_id: $('cat-parent').value ? Number($('cat-parent').value) : null,
				product_count: Math.max(0, parseInt($('cat-count').value, 10) || 0),
				banner_img: $('cat-banner').value.trim() || null,
				description: $('cat-desc').value.trim(),
				sort_order: existingId ? ((state.categories.find(function (c) { return Number(c.id) === existingId; }) || {}).sort_order || 99) : (state.categories.length + 1)
			};

			if (existingId) {
				await apiFetch('categories?id=eq.' + existingId, {
					method: 'PATCH',
					headers: { 'Content-Type': 'application/json', 'Prefer': 'return=minimal' },
					body: JSON.stringify(payload)
				});
			} else {
				await apiFetch('categories', {
					method: 'POST',
					headers: { 'Content-Type': 'application/json', 'Prefer': 'return=minimal' },
					body: JSON.stringify(payload)
				});
			}

			await logActivity(existingId ? 'Updated category' : 'Added category', 'Categories', payload.name);
			clearStorefrontCache();
			$('pt-category-modal').close();
			await loadAllData();
			showToast('Category saved.');
		} catch (err) {
			showToast('Save category failed: ' + err.message, true);
		} finally {
			saveBtn.disabled = false;
		}
	});

	$('pt-cat-assign-form').addEventListener('submit', async function (e) {
		e.preventDefault();
		var saveBtn = $('assign-save-btn');
		saveBtn.disabled = true;
		try {
			var catId = Number($('assign-cat-id').value);
			var cat = state.categories.find(function (c) { return Number(c.id) === catId; });
			if (!cat) { return; }
			var checkedMap = {};
			document.querySelectorAll('input[name="assign-prod-ids"]:checked').forEach(function (el) { checkedMap[Number(el.value)] = true; });
			var shownIds = {};
			document.querySelectorAll('input[name="assign-prod-ids"]').forEach(function (el) { shownIds[Number(el.value)] = true; });

			var updatedCount = 0;
			for (var i = 0; i < state.products.length; i++) {
				var p = state.products[i];
				if (!shownIds[p.id]) { continue; }
				var had = (p.categories || []).some(function (c) { return Number(c.id) === catId; });
				var want = Boolean(checkedMap[p.id]);
				if (had === want) { continue; }

				var nextCats = (p.categories || []).filter(function (c) { return Number(c.id) !== catId; });
				if (want) { nextCats.push({ id: cat.id, name: cat.name, slug: cat.slug }); }

				await apiFetch('products?id=eq.' + p.id, {
					method: 'PATCH',
					headers: { 'Content-Type': 'application/json', 'Prefer': 'return=minimal' },
					body: JSON.stringify({ categories: nextCats })
				});
				if (want) {
					await apiFetch('product_categories', {
						method: 'POST',
						headers: { 'Content-Type': 'application/json', 'Prefer': 'resolution=ignore-duplicates,return=minimal' },
						body: JSON.stringify({ product_id: p.id, category_id: catId })
					});
				} else {
					await apiFetch('product_categories?product_id=eq.' + p.id + '&category_id=eq.' + catId, { method: 'DELETE' });
				}
				updatedCount++;
			}

			await logActivity('Updated category assignments (' + updatedCount + ' items)', 'Categories', cat.name);
			clearStorefrontCache();
			$('pt-cat-assign-modal').close();
			await loadAllData();
			showToast('Updated ' + updatedCount + ' product assignment(s).');
		} catch (err) {
			showToast('Assignment save failed: ' + err.message, true);
		} finally {
			saveBtn.disabled = false;
		}
	});

	// Projects & Services Save
	$('pt-project-form').addEventListener('submit', async function (e) {
		e.preventDefault();
		var btn = $('proj-save-btn');
		btn.disabled = true;
		try {
			var existingId = $('proj-id').value ? Number($('proj-id').value) : null;
			var payload = {
				title: $('proj-title').value.trim(),
				category: $('proj-category').value.trim(),
				location: $('proj-location').value.trim() || 'Lahore',
				status: $('proj-status').value,
				image_url: $('proj-image').value.trim(),
				description: $('proj-desc').value.trim(),
				updated_at: new Date().toISOString()
			};
			if (existingId) {
				await apiFetch('projects?id=eq.' + existingId, {
					method: 'PATCH',
					headers: { 'Content-Type': 'application/json', 'Prefer': 'return=minimal' },
					body: JSON.stringify(payload)
				});
			} else {
				await apiFetch('projects', {
					method: 'POST',
					headers: { 'Content-Type': 'application/json', 'Prefer': 'return=minimal' },
					body: JSON.stringify(payload)
				});
			}
			await logActivity(existingId ? 'Updated project' : 'Added project', 'Projects', payload.title);
			$('pt-project-modal').close();
			await loadAllData();
			showToast('Project saved.');
		} catch (err) {
			showToast('Save project failed: ' + err.message, true);
		} finally {
			btn.disabled = false;
		}
	});

	$('pt-service-form').addEventListener('submit', async function (e) {
		e.preventDefault();
		var btn = $('srv-save-btn');
		btn.disabled = true;
		try {
			var existingId = $('srv-id').value ? Number($('srv-id').value) : null;
			var payload = {
				title: $('srv-title').value.trim(),
				category: $('srv-category').value.trim(),
				status: $('srv-status').value,
				image_url: $('srv-image').value.trim(),
				description: $('srv-desc').value.trim(),
				updated_at: new Date().toISOString()
			};
			if (existingId) {
				await apiFetch('services?id=eq.' + existingId, {
					method: 'PATCH',
					headers: { 'Content-Type': 'application/json', 'Prefer': 'return=minimal' },
					body: JSON.stringify(payload)
				});
			} else {
				await apiFetch('services', {
					method: 'POST',
					headers: { 'Content-Type': 'application/json', 'Prefer': 'return=minimal' },
					body: JSON.stringify(payload)
				});
			}
			await logActivity(existingId ? 'Updated service' : 'Added service', 'Services', payload.title);
			$('pt-service-modal').close();
			await loadAllData();
			showToast('Service saved.');
		} catch (err) {
			showToast('Save service failed: ' + err.message, true);
		} finally {
			btn.disabled = false;
		}
	});

	// Store Page, Homepage Content & Website Settings Save
	$('pt-page-form').addEventListener('submit', async function (e) {
		e.preventDefault();
		var btn = $('page-save-btn');
		btn.disabled = true;
		try {
			var slug = $('page-slug').value;
			await apiFetch('pages?slug=eq.' + encodeURIComponent(slug), {
				method: 'PATCH',
				headers: { 'Content-Type': 'application/json', 'Prefer': 'return=minimal' },
				body: JSON.stringify({
					title: $('page-title').value.trim(),
					html: $('page-html').value,
					updated_at: new Date().toISOString()
				})
			});
			await logActivity('Updated page', 'Store Pages', slug);
			clearStorefrontCache();
			$('pt-page-modal').close();
			await loadAllData();
			showToast('Store page saved.');
		} catch (err) {
			showToast('Save page failed: ' + err.message, true);
		} finally {
			btn.disabled = false;
		}
	});

	$('pt-hero-content-form').addEventListener('submit', async function (e) {
		e.preventDefault();
		var btn = $('cm-hero-save-btn');
		btn.disabled = true;
		try {
			await apiFetch('site_settings?id=eq.default', {
				method: 'PATCH',
				headers: { 'Content-Type': 'application/json', 'Prefer': 'return=minimal' },
				body: JSON.stringify({
					hero_eyebrow: $('cm-hero-eyebrow').value.trim(),
					hero_heading: $('cm-hero-heading').value.trim(),
					hero_cta: $('cm-hero-cta').value.trim(),
					updated_at: new Date().toISOString()
				})
			});
			await logActivity('Updated homepage hero copy', 'Content Management', $('cm-hero-heading').value.trim());
			clearStorefrontCache();
			await loadAllData();
			showToast('Homepage hero content saved.');
		} catch (err) {
			showToast('Save homepage content failed: ' + err.message, true);
		} finally {
			btn.disabled = false;
		}
	});

	$('pt-settings-form').addEventListener('submit', async function (e) {
		e.preventDefault();
		var btn = $('set-save-btn');
		btn.disabled = true;
		try {
			await apiFetch('site_settings?id=eq.default', {
				method: 'PATCH',
				headers: { 'Content-Type': 'application/json', 'Prefer': 'return=minimal' },
				body: JSON.stringify({
					site_title: $('set-title').value.trim(),
					logo_url: $('set-logo').value.trim(),
					meta_description: $('set-meta-desc').value.trim(),
					email: $('set-email').value.trim(),
					whatsapp_number: $('set-whatsapp').value.trim(),
					primary_phone: $('set-phone-1').value.trim(),
					secondary_phone: $('set-phone-2').value.trim(),
					dha_phone: $('set-phone-dha').value.trim(),
					facebook_url: $('set-fb').value.trim(),
					instagram_url: $('set-ig').value.trim(),
					showroom_1: $('set-showroom-1').value.trim(),
					showroom_2: $('set-showroom-2').value.trim(),
					footer_blurb: $('set-footer-blurb').value.trim(),
					updated_at: new Date().toISOString()
				})
			});
			await logActivity('Updated website settings', 'Website Settings', $('set-title').value.trim());
			clearStorefrontCache();
			await loadAllData();
			showToast('Website settings saved to Supabase.');
		} catch (err) {
			showToast('Save settings failed: ' + err.message, true);
		} finally {
			btn.disabled = false;
		}
	});

	bootstrapAuth();
})();
