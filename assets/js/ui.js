/**
 * Storefront UI interactions.
 *
 * No framework, no jQuery. Deferred, so nothing here blocks first paint.
 */
(function () {
	'use strict';

	/**
	 * Publish the sticky header's real height as --fr-header-h, so the desktop
	 * hero can fill exactly the rest of the screen. Kept live: the header can
	 * change height with text zoom, a wrapping menu or a different breakpoint.
	 */
	(function () {
		var header = document.querySelector('.fr-header');
		if (!header) {
			return;
		}

		var publish = function () {
			document.documentElement.style.setProperty(
				'--fr-header-h',
				header.getBoundingClientRect().height + 'px'
			);
		};

		publish();

		if (window.ResizeObserver) {
			new ResizeObserver(publish).observe(header);
		}
	})();

	/*
	 * Desktop two-row header: scrolling down hides the top row (logo, search,
	 * cart) so only the menu row stays on screen; scrolling up brings it back.
	 * CSS does the slide (`.fr-header.is-condensed`, desktop only), so on phones
	 * the class is harmless. Small movements are ignored so it doesn't flicker,
	 * and near the top of the page the full header always shows. Kept open
	 * while the search box has focus, so typing never scrolls it away.
	 */
	(function () {
		var header = document.querySelector('.fr-header');
		if (!header) {
			return;
		}

		var lastY = window.scrollY;
		var TOP = 120;
		var NUDGE = 6;

		window.addEventListener('scroll', function () {
			var y = window.scrollY;
			var delta = y - lastY;

			if (y < TOP || header.contains(document.activeElement) && document.activeElement.matches('input')) {
				header.classList.remove('is-condensed');
				lastY = y;
				return;
			}

			if (Math.abs(delta) < NUDGE) {
				return;
			}

			header.classList.toggle('is-condensed', delta > 0);
			lastY = y;
		}, { passive: true });
	})();

	/**
	 * Wire a button to show or hide a target element, keeping aria-expanded
	 * honest so screen readers report the real state.
	 *
	 * @param {string}   selector Attribute selector for the trigger.
	 * @param {Function} onToggle Called with (target, isOpen).
	 */
	function bindToggle(selector, onToggle) {
		document.querySelectorAll(selector).forEach(function (trigger) {
			var targetId = trigger.getAttribute('aria-controls');
			var target = targetId ? document.getElementById(targetId) : null;
			if (!target) {
				return;
			}

			trigger.addEventListener('click', function () {
				var isOpen = trigger.getAttribute('aria-expanded') === 'true';
				trigger.setAttribute('aria-expanded', String(!isOpen));
				onToggle(target, !isOpen);
			});
		});
	}

	/**
	 * Show or hide the slide-out menu, keeping the scrim and the trigger in step.
	 *
	 * @param {boolean} open Whether the panel should be open.
	 */
	function setNavOpen(open) {
		var nav = document.getElementById('fr-nav');
		var scrim = document.querySelector('.fr-navscrim');

		if (!nav) {
			return;
		}

		if (open) {
			nav.setAttribute('data-open', 'true');
		} else {
			nav.removeAttribute('data-open');
		}

		if (scrim) {
			scrim.hidden = !open;
		}

		document.body.classList.toggle('fr-nav-open', open);

		document.querySelectorAll('[data-fr-nav-toggle]').forEach(function (btn) {
			btn.setAttribute('aria-expanded', String(open));
		});

		// Collapse any open accordion when the whole menu closes.
		if (!open) {
			nav.querySelectorAll('.fr-nav__item[data-open="true"]').forEach(function (item) {
				item.removeAttribute('data-open');
				var toggle = item.querySelector('.fr-nav__toggle');
				if (toggle) {
					toggle.setAttribute('aria-expanded', 'false');
				}
			});
		}
	}

	document.addEventListener('click', function (event) {
		if (event.target.closest('[data-fr-nav-toggle]')) {
			event.preventDefault();
			setNavOpen(document.getElementById('fr-nav').getAttribute('data-open') !== 'true');
			return;
		}

		// The scrim and the panel's own close button share this attribute.
		if (event.target.closest('[data-fr-nav-close]')) {
			event.preventDefault();
			setNavOpen(false);
		}
	});

	/**
	 * Navigation panels.
	 *
	 * On pointer devices the panels open on hover through CSS alone, so nothing
	 * here runs. The button matters on touch and for keyboard users: it opens
	 * the panel without hijacking the parent link, so tapping "Living Room"
	 * still goes to Living Room.
	 */
	document.querySelectorAll('.fr-nav__toggle').forEach(function (toggle) {
		toggle.addEventListener('click', function (event) {
			event.preventDefault();

			var item = toggle.closest('.fr-nav__item');
			if (!item) {
				return;
			}

			var open = item.getAttribute('data-open') === 'true';

			// One panel at a time keeps the mobile menu navigable.
			toggle.closest('.fr-nav__list').querySelectorAll('.fr-nav__item[data-open="true"]').forEach(function (other) {
				if (other !== item) {
					other.removeAttribute('data-open');
					var t = other.querySelector('.fr-nav__toggle');
					if (t) {
						t.setAttribute('aria-expanded', 'false');
					}
				}
			});

			if (open) {
				item.removeAttribute('data-open');
			} else {
				item.setAttribute('data-open', 'true');
			}

			toggle.setAttribute('aria-expanded', String(!open));

			var link = item.querySelector('.fr-nav__link');
			if (link) {
				link.setAttribute('aria-expanded', String(!open));
			}
		});
	});

	// Escape closes an open panel and returns focus to its trigger.
	document.addEventListener('keydown', function (event) {
		if (event.key !== 'Escape') {
			return;
		}

		var open = document.querySelector('.fr-nav__item[data-open="true"]');

		// Nothing expanded inside, but the panel itself may be open.
		if (!open) {
			var panel = document.getElementById('fr-nav');
			if (panel && panel.getAttribute('data-open') === 'true') {
				setNavOpen(false);
				var burger = document.querySelector('[data-fr-nav-toggle]');
				if (burger) {
					burger.focus();
				}
			}
			return;
		}

		open.removeAttribute('data-open');

		var toggle = open.querySelector('.fr-nav__toggle');
		if (toggle) {
			toggle.setAttribute('aria-expanded', 'false');
		}

		var link = open.querySelector('.fr-nav__link');
		if (link) {
			link.setAttribute('aria-expanded', 'false');
			link.focus();
		}
	});

	bindToggle('[data-fr-search-toggle]', function (bar, open) {
		bar.hidden = !open;
		if (open) {
			var field = bar.querySelector('input[type="search"]');
			if (field) {
				field.focus();
			}
		}
	});

	// Close the search bar on Escape, returning focus to its trigger.
	document.addEventListener('keydown', function (event) {
		if (event.key !== 'Escape') {
			return;
		}

		var bar = document.getElementById('fr-search');
		if (bar && !bar.hidden) {
			bar.hidden = true;
			var trigger = document.querySelector('[data-fr-search-toggle]');
			if (trigger) {
				trigger.setAttribute('aria-expanded', 'false');
				trigger.focus();
			}
		}
	});

	/**
	 * Product gallery: clicking a thumbnail swaps the main image.
	 *
	 * Replaces flexslider + zoom + PhotoSwipe. Keyboard works for free because
	 * the thumbnails are real buttons.
	 */
	document.querySelectorAll('[data-fr-gallery]').forEach(function (gallery) {
		var main = gallery.querySelector('.fr-gallery__main img');
		var thumbs = gallery.querySelectorAll('.fr-gallery__thumb');

		if (!main || !thumbs.length) {
			return;
		}

		thumbs.forEach(function (thumb) {
			thumb.addEventListener('click', function () {
				var full = thumb.getAttribute('data-full');
				if (!full) {
					return;
				}

				main.src = full;
				main.srcset = thumb.getAttribute('data-srcset') || '';

				thumbs.forEach(function (other) {
					other.classList.toggle('is-active', other === thumb);
					other.setAttribute('aria-current', other === thumb ? 'true' : 'false');
				});
			});
		});
	});

	/**
	 * Recalculate delivery when the city changes.
	 *
	 * Storefront only refreshes the order review when the country or state
	 * select changes — it binds nothing to address text inputs. Delivery here is
	 * priced by city, so without this the customer types "Karachi" and the
	 * charge silently stays at the Lahore rate until they reach the next step.
	 *
	 * Debounced, so it fires once the customer stops typing rather than on every
	 * keystroke, and skipped when the value has not actually changed.
	 */
	(function watchCityField() {
		if (typeof window.jQuery === 'undefined') {
			return;
		}

		var $ = window.jQuery;
		var DEBOUNCE_MS = 700;

		$(document.body).on(
			'input change',
			'#billing_city, #shipping_city, #calc_shipping_city',
			function () {
				var field = this;
				var value = (field.value || '').trim().toLowerCase();

				if (field.dataset.ptLastCity === value) {
					return;
				}

				window.clearTimeout(field.ptCityTimer);

				field.ptCityTimer = window.setTimeout(function () {
					field.dataset.ptLastCity = value;

					// The cart page has its own calculator form; only the
					// checkout listens for update_checkout.
					if ($('form.fr-checkout-form').length) {
						$(document.body).trigger('update_checkout');
					}
				}, DEBOUNCE_MS);
			}
		);

		// Update immediately when the field loses focus, so tabbing straight to
		// payment does not skip the recalculation.
		$(document.body).on('blur', '#billing_city, #shipping_city', function () {
			var value = (this.value || '').trim().toLowerCase();
			if (this.dataset.ptLastCity !== value && $('form.fr-checkout-form').length) {
				this.dataset.ptLastCity = value;
				window.clearTimeout(this.ptCityTimer);
				$(document.body).trigger('update_checkout');
			}
		});
	})();

	/**
	 * Basket drawer.
	 *
	 * Contents and the header count are refreshed by Storefront own fragment
	 * AJAX, so nothing here touches prices — it only shows and hides the panel
	 * and manages focus.
	 */
	var drawer = document.getElementById('fr-cart');
	var lastFocused = null;

	function openDrawer() {
		if (!drawer) {
			return;
		}

		lastFocused = document.activeElement;
		drawer.hidden = false;

		/*
		 * Force a reflow so the browser registers the un-hidden starting state
		 * before the class change, which is what makes the slide animate rather
		 * than snap.
		 *
		 * This used to sit inside requestAnimationFrame, which is throttled in
		 * backgrounded or non-compositing tabs — the drawer would then unhide
		 * but never slide in, leaving the panel stranded off-screen.
		 */
		void drawer.offsetHeight;
		drawer.setAttribute('data-open', 'true');

		document.body.classList.add('fr-drawer-open');
		document.querySelectorAll('[data-fr-cart-toggle]').forEach(function (btn) {
			btn.setAttribute('aria-expanded', 'true');
		});

		/*
		 * `button[...]`, not just the attribute: the scrim carries the same one
		 * and comes first in the markup, so a bare selector returned the scrim
		 * div and focus() quietly did nothing — leaving focus on the body
		 * behind an open drawer.
		 */
		var close = drawer.querySelector('button[data-fr-cart-close]');
		if (close && close.focus) {
			close.focus();
		}
	}

	function closeDrawer() {
		if (!drawer || drawer.hidden) {
			return;
		}

		drawer.removeAttribute('data-open');
		document.body.classList.remove('fr-drawer-open');
		document.querySelectorAll('[data-fr-cart-toggle]').forEach(function (btn) {
			btn.setAttribute('aria-expanded', 'false');
		});

		// Wait for the slide-out to finish before removing it from the tree.
		window.setTimeout(function () {
			drawer.hidden = true;
			if (lastFocused && lastFocused.focus) {
				lastFocused.focus();
			}
		}, 320);
	}

	document.querySelectorAll('[data-fr-cart-toggle]').forEach(function (btn) {
		btn.addEventListener('click', function (event) {
			event.preventDefault();
			if (drawer && drawer.hidden) {
				openDrawer();
			} else {
				closeDrawer();
			}
		});
	});

	if (drawer) {
		drawer.addEventListener('click', function (event) {
			if (event.target.closest('[data-fr-cart-close]')) {
				event.preventDefault();
				closeDrawer();
			}
		});
	}

	document.addEventListener('keydown', function (event) {
		if (event.key === 'Escape') {
			closeDrawer();
		}
	});

	/*
	 * Adding to the cart slides the drawer open, confirming the action without
	 * navigating away from the product.
	 *
	 * Bound through jQuery deliberately. Storefront fires `added_to_cart` with
	 * jQuery's trigger(), which for a custom event only runs jQuery-bound
	 * handlers — a native addEventListener never hears it, so the drawer would
	 * silently fail to open while everything else worked.
	 */
	// Sort dropdown is handled by store.js to preserve active category and filter params.

	// Keep focus inside the panel while it is open.
	document.addEventListener('focusin', function (event) {
		if (!drawer || drawer.hidden) {
			return;
		}

		var panel = drawer.querySelector('.fr-drawer__panel');
		if (panel && !panel.contains(event.target)) {
			var first = panel.querySelector('button, a[href]');
			if (first) {
				first.focus();
			}
		}
	});

	/**
	 * Keep blank filter fields out of the submitted URL.
	 *
	 * A GET form posts its empty inputs, so leaving the price boxes alone still
	 * produced `?q=sofa&min_price=&max_price=`. The server now discards blank
	 * bounds, so this is only about the address bar — a filtered page should
	 * carry the filters actually applied and nothing else, because that URL is
	 * what gets bookmarked and shared.
	 *
	 * Purely cosmetic, and the page works identically without it.
	 */
	(function trimEmptyFilters() {
		var form = document.querySelector('.fr-filters__form');
		if (!form) {
			return;
		}

		form.addEventListener('submit', function () {
			var spent = [];

			Array.prototype.forEach.call(form.elements, function (field) {
				if (field.name && field.value === '') {
					field.disabled = true;
					spent.push(field);
				}
			});

			/*
			 * Re-enabled on the next tick. The form data is gathered
			 * synchronously during submit, so this cannot strip a value that
			 * was meant to go — but it does leave the fields usable if the
			 * navigation is cancelled or the visitor comes back to the page.
			 */
			window.setTimeout(function () {
				spent.forEach(function (field) {
					field.disabled = false;
				});
			}, 0);
		});
	})();

	/**
	 * Filter drawer.
	 *
	 * On the narrow layout the sidebar is a drawer off the right edge, opened
	 * from the toolbar. Same shell and the same timings as the basket and the
	 * menu — three panels come off that edge and they should feel like one
	 * behaviour, not three.
	 *
	 * The markup is the same in both layouts; only CSS decides which one it is.
	 * That keeps the ids and the form single, and means this code has nothing to
	 * do beyond opening and closing.
	 */
	(function filterDrawer() {
		var wrap = document.getElementById('fr-filters');
		var toggles = document.querySelectorAll('[data-fr-filters-toggle]');

		if (!wrap || !toggles.length) {
			return;
		}

		var opener = null;

		var isOpen = function () {
			return wrap.getAttribute('data-open') === 'true';
		};

		var open = function (from) {
			opener = from || document.activeElement;
			wrap.setAttribute('data-open', 'true');

			/*
			 * Its own lock class, not the shared fr-drawer-open. The stylesheet
			 * applies this one only below the breakpoint, so widening the window
			 * releases the page whether or not the listener below ever runs — a
			 * scroll lock that outlives its drawer leaves the whole site stuck.
			 */
			document.body.classList.add('fr-filters-open');

			toggles.forEach(function (btn) {
				btn.setAttribute('aria-expanded', 'true');
			});

			/*
			 * Force the style flush before moving focus. The panel is only
			 * revealed by the attribute above, and focus() on an element still
			 * inside a `visibility: hidden` subtree is silently ignored — which
			 * left focus on the body with an open drawer in front of it.
			 */
			void wrap.offsetHeight;

			/*
			 * `button[...]`, not just the attribute: the scrim carries the same
			 * one and comes first in the markup, so a bare selector returns a
			 * plain div and focus() quietly does nothing.
			 */
			var closeBtn = wrap.querySelector('button[data-fr-filters-close]');
			if (closeBtn && closeBtn.focus) {
				closeBtn.focus();
			}
		};

		var close = function () {
			if (!isOpen()) {
				return;
			}

			wrap.removeAttribute('data-open');
			document.body.classList.remove('fr-filters-open');

			toggles.forEach(function (btn) {
				btn.setAttribute('aria-expanded', 'false');
			});

			if (opener && opener.focus) {
				opener.focus();
			}
			opener = null;
		};

		toggles.forEach(function (btn) {
			btn.addEventListener('click', function () {
				if (isOpen()) {
					close();
				} else {
					open(btn);
				}
			});
		});

		// The scrim and the panel's own close button share this attribute.
		wrap.addEventListener('click', function (event) {
			if (event.target.closest('[data-fr-filters-close]')) {
				event.preventDefault();
				close();
			}
		});

		document.addEventListener('keydown', function (event) {
			if (event.key === 'Escape') {
				close();
			}
		});

		/*
		 * Widening the window past the breakpoint turns the drawer back into a
		 * column. Left open, the body would stay scroll-locked behind a panel
		 * that is no longer a panel.
		 */
		var wide = window.matchMedia('(min-width: 1000px)');
		var onWide = function () {
			if (wide.matches) {
				close();
			}
		};

		if (wide.addEventListener) {
			wide.addEventListener('change', onWide);
		} else if (wide.addListener) {
			wide.addListener(onWide);
		}

		// Focus stays in the panel while it is open.
		document.addEventListener('focusin', function (event) {
			if (!isOpen() || wrap.contains(event.target)) {
				return;
			}

			var first = wrap.querySelector('button, a[href], input');
			if (first) {
				first.focus();
			}
		});
	})();

	/**
	 * Looping video on a category tile.
	 *
	 * Held back until it is worth spending: the file is only fetched once the
	 * tile scrolls into view, and never for someone who has asked not to spend.
	 * Everyone else keeps the still photograph underneath, which is the real
	 * content — the video is decoration and is treated as optional.
	 */
	(function tileVideos() {
		var videos = document.querySelectorAll('[data-fr-tile-video]');
		if (!videos.length) {
			return;
		}

		var calm = window.matchMedia('(prefers-reduced-motion: reduce)');
		var conn = navigator.connection || {};

		/*
		 * Phones get this too. The feature tile is full-width on a small screen,
		 * so it is the largest thing on the page there — exactly where the motion
		 * is worth the most — and at under 2MB it costs about one product photo.
		 *
		 * What still opts out: anyone asking for reduced motion, anyone on
		 * Save-Data, and 2G. Those are requests not to spend, rather than guesses
		 * about the device.
		 */
		var wanted = !calm.matches
			&& !conn.saveData
			&& !/2g/.test(conn.effectiveType || '');

		if (!wanted) {
			videos.forEach(function (v) {
				v.remove();
			});
			return;
		}

		var start = function (video) {
			if (video.getAttribute('src')) {
				return;
			}
			video.setAttribute('src', video.getAttribute('data-fr-tile-video'));
			video.load();
			var playing = video.play();
			if (playing && playing.catch) {
				playing.catch(function () {
					// Autoplay refused: the still underneath is already correct,
					// so the tile simply stays as it was.
					video.remove();
				});
			}
			video.addEventListener('playing', function () {
				video.classList.add('is-playing');
			}, { once: true });
		};

		if (!('IntersectionObserver' in window)) {
			videos.forEach(start);
			return;
		}

		var io = new IntersectionObserver(function (entries) {
			entries.forEach(function (entry) {
				if (entry.isIntersecting) {
					start(entry.target);
					io.unobserve(entry.target);
				}
			});
		}, { rootMargin: '200px' });

		videos.forEach(function (v) {
			io.observe(v);
		});

		// Nothing should be decoding in a tab nobody is looking at.
		document.addEventListener('visibilitychange', function () {
			videos.forEach(function (v) {
				if (!v.getAttribute('src')) {
					return;
				}
				if (document.hidden) {
					v.pause();
				} else {
					var p = v.play();
					if (p && p.catch) { p.catch(function () {}); }
				}
			});
		});
	})();

	/**
	 * Quantity steppers.
	 *
	 * The native number spinner is a pair of 6px arrows, which is not a thumb
	 * target. These buttons drive the same input, so Storefront own scripts
	 * keep reading the value they always did.
	 *
	 * Delegated from the document because the cart refreshes its rows over AJAX
	 * — steppers bound at load would go dead the moment a quantity changed.
	 */
	document.addEventListener('click', function (event) {
		var step = event.target.closest('[data-fr-qty]');
		if (!step) {
			return;
		}

		var wrap = step.closest('.fr-quantity');
		var input = wrap && wrap.querySelector('input.fr-qty-input');
		if (!input) {
			return;
		}

		var by = parseFloat(step.getAttribute('data-fr-qty')) || 0;
		var stepSize = parseFloat(input.getAttribute('step')) || 1;
		var min = input.getAttribute('min') === null ? 0 : parseFloat(input.getAttribute('min'));
		var max = input.getAttribute('max') === '' || input.getAttribute('max') === null
			? Infinity
			: parseFloat(input.getAttribute('max'));

		var next = (parseFloat(input.value) || 0) + (by * stepSize);

		if (next < min) { next = min; }
		if (next > max) { next = max; }

		if (next === parseFloat(input.value)) {
			return;
		}

		input.value = String(next);

		// `change` is what Storefront listens for; `input` is what any of our
		// own listeners would. Fire both so nothing has to guess.
		input.dispatchEvent(new Event('input', { bubbles: true }));
		input.dispatchEvent(new Event('change', { bubbles: true }));
	});

	/**
	 * Enquiry form: mark the submission as coming from a real browser.
	 *
	 * The field is empty in the HTML; bots that post the form without running
	 * script send it empty and PT_Enquiries files them as spam (2026-09-25).
	 */
	document.addEventListener('submit', function (event) {
		var form = event.target;

		if (form.matches && form.matches('.fr-enquiry__form') && form.elements.pt_human) {
			form.elements.pt_human.value = form.getAttribute('data-fr-human') || '';
		}
	}, true);

	/**
	 * Dialogs.
	 *
	 * Native <dialog>, so the focus trap, the inert background and Escape all
	 * come from the browser. This only opens and closes it, and returns focus
	 * to whatever opened it.
	 */
	(function dialogs() {
		document.addEventListener('click', function (event) {
			var open = event.target.closest('[data-fr-dialog-open]');

			if (open) {
				var dialog = document.getElementById(open.getAttribute('data-fr-dialog-open'));

				if (dialog && typeof dialog.showModal === 'function') {
					event.preventDefault();
					dialog.showModal();

					/*
					 * Hand focus back to whatever opened this once it closes,
					 * however it closed — button, backdrop or Escape.
					 *
					 * Bound on the dialog itself rather than delegated from the
					 * document. `close` does not bubble, so a delegated version
					 * would depend on capture-phase delivery of a non-bubbling
					 * event reaching document — true per spec, but a needless
					 * thing to rely on when the element is right here.
					 */
					dialog.addEventListener('close', function () {
						if (open.focus) {
							open.focus();
						}
					}, { once: true });
				}

				return;
			}

			var close = event.target.closest('[data-fr-dialog-close]');
			if (close) {
				var owner = close.closest('dialog');
				if (owner) {
					event.preventDefault();
					owner.close();
				}
				return;
			}

			/*
			 * Clicking the backdrop closes it. The backdrop is not a separate
			 * element, so the test is whether the click landed on the dialog
			 * box itself rather than inside its panel.
			 */
			if (event.target.tagName === 'DIALOG' && event.target.classList.contains('fr-dialog')) {
				event.target.close();
			}
		});
	})();

	/**
	 * Hero slider.
	 *
	 * The banners arrive from the client as finished artwork with the wording
	 * already in the picture, in two shapes and sometimes as MP4. So this does
	 * two jobs: choose the right shape for the viewport, and move between
	 * slides.
	 *
	 * Stills at both breakpoints are handled by <picture> in the markup and
	 * never reach the resolve step below.
	 */
	document.querySelectorAll('[data-fr-hero]').forEach(function (hero) {
		var track = hero.querySelector('.fr-hero__track');
		var slides = Array.prototype.slice.call(hero.querySelectorAll('.fr-hero__slide'));

		if (!track || !slides.length) {
			return;
		}

		var dots = Array.prototype.slice.call(hero.querySelectorAll('[data-fr-hero-dot]'));
		var playPause = hero.querySelector('[data-fr-hero-playpause]');
		var playPauseLabel = hero.querySelector('[data-fr-hero-playpause-label]');
		var single = hero.getAttribute('data-fr-hero-single') === 'true' || slides.length < 2;
		var breakpoint = parseInt(hero.getAttribute('data-fr-hero-breakpoint'), 10) || 768;

		var narrow = window.matchMedia('(max-width: ' + (breakpoint - 0.02) + 'px)');
		var calm = window.matchMedia('(prefers-reduced-motion: reduce)');

		var index = 0;
		var timer = null;
		// Paused by the visitor, as opposed to paused because the pointer is
		// resting on the hero. Only the first survives a mouseleave.
		var stopped = calm.matches;

		/**
		 * Point a slot's media at its URL.
		 *
		 * Both breakpoints ship with their URLs in data attributes and nothing
		 * loaded; this assigns the one that applies. The other is left alone,
		 * so a phone never fetches the desktop video and vice versa.
		 *
		 * @param {Element} slide Slide element.
		 */
		function resolveMedia(slide) {
			var wanted = narrow.matches ? 'mobile' : 'desktop';
			var slots = slide.querySelectorAll('.fr-hero__slot');

			slots.forEach(function (slot) {
				// With one slot the same media serves both breakpoints.
				var applies = slots.length === 1 || slot.getAttribute('data-fr-bp') === wanted;

				slot.hidden = !applies;

				if (!applies) {
					return;
				}

				var media = slot.querySelector('[data-fr-src]');
				if (!media || media.getAttribute('src')) {
					return;
				}

				var srcset = media.getAttribute('data-fr-srcset');
				if (srcset) {
					media.setAttribute('srcset', srcset);
				}

				media.setAttribute('src', media.getAttribute('data-fr-src'));

				if (media.tagName === 'VIDEO') {
					media.load();
				}
			});
		}

		/**
		 * The video on a slide, if it has one showing at this breakpoint.
		 *
		 * @param {Element} slide Slide element.
		 * @return {HTMLVideoElement|null}
		 */
		function videoIn(slide) {
			var slots = Array.prototype.slice.call(slide.querySelectorAll('.fr-hero__slot'));
			var visible = slots.filter(function (slot) {
				return !slot.hidden;
			});

			var scope = visible.length ? visible[0] : slide;
			return scope.querySelector('video');
		}

		function clearTimer() {
			if (timer) {
				window.clearTimeout(timer);
				timer = null;
			}
		}

		/**
		 * Queue the move to the next slide.
		 *
		 * A video slide runs to its own length rather than the slide's stated
		 * seconds, so a 12-second clip is never cut off at 6 — normally the
		 * `ended` event moves things on first.
		 *
		 * A timer is still armed behind that event, long enough to let the clip
		 * finish. `ended` is not guaranteed to arrive: a stalled download, a
		 * decode failure or a browser that suspends playback all leave it
		 * silent, and with nothing else pending the slideshow would stop on that
		 * slide for good. The backstop costs one timer and removes that class of
		 * dead end entirely.
		 */
		function schedule() {
			clearTimer();

			if (single || stopped) {
				return;
			}

			var slide = slides[index];
			var seconds = parseInt(slide.getAttribute('data-fr-seconds'), 10) || 6;
			var video = videoIn(slide);
			var wait = seconds;

			if (video) {
				var duration = isFinite(video.duration) ? video.duration : 0;

				wait = duration
					// Whatever is left to play, plus a moment for `ended`.
					? Math.max(0, duration - video.currentTime) + 1.5
					// Length unknown yet: give it room rather than cutting in.
					: seconds * 2;
			}

			timer = window.setTimeout(function () {
				go(index + 1);
			}, wait * 1000);
		}

		/**
		 * Move to a slide.
		 *
		 * @param {number} next Target index; wraps at either end.
		 */
		function go(next) {
			var count = slides.length;
			index = ((next % count) + count) % count;

			track.style.transform = 'translateX(' + (index * -100) + '%)';

			slides.forEach(function (slide, i) {
				var active = i === index;

				slide.classList.toggle('is-active', active);

				if (!single) {
					// inert keeps the links on off-screen slides out of the tab
					// order, so tabbing does not wander into hidden artwork.
					if (active) {
						slide.removeAttribute('inert');
					} else {
						slide.setAttribute('inert', '');
					}
				}

				var video = slide.querySelector('video');

				if (!video) {
					return;
				}

				if (active) {
					// Neighbours are pre-resolved below, so by now this has a src.
					if (!stopped) {
						var playing = video.play();
						if (playing && playing.catch) {
							playing.catch(function () {
								// Autoplay refused; the timer still moves things on.
								schedule();
							});
						}
					}
				} else {
					video.pause();
					video.currentTime = 0;
				}
			});

			dots.forEach(function (dot, i) {
				dot.setAttribute('aria-selected', i === index ? 'true' : 'false');
			});

			// Resolve the neighbours too, so the next slide is ready before it
			// is asked for rather than loading in view.
			resolveMedia(slides[index]);
			resolveMedia(slides[(index + 1) % slides.length]);

			schedule();
		}

		/**
		 * Reflect the paused state on the button and in the timers.
		 *
		 * @param {boolean} pause Whether the visitor wants it stopped.
		 */
		function setStopped(pause) {
			stopped = pause;

			if (playPause) {
				playPause.setAttribute('aria-pressed', String(pause));
			}

			if (playPauseLabel) {
				playPauseLabel.textContent = pause ? 'Play slideshow' : 'Pause slideshow';
			}

			hero.classList.toggle('is-paused', pause);

			var video = videoIn(slides[index]);

			if (pause) {
				clearTimer();
				if (video) {
					video.pause();
				}
			} else {
				if (video) {
					var playing = video.play();
					if (playing && playing.catch) {
						playing.catch(function () {});
					}
				}
				schedule();
			}
		}

		// Advance when a video finishes rather than cutting it off mid-clip.
		hero.addEventListener(
			'ended',
			function (event) {
				if (event.target.tagName !== 'VIDEO' || single || stopped) {
					return;
				}
				go(index + 1);
			},
			true
		);

		/*
		 * A video that cannot be decoded or fetched never fires `ended`, and a
		 * video slide is deliberately not put on a timer — so without this the
		 * slideshow would stop dead on a bad file. Fall back to the slide's own
		 * duration and carry on.
		 */
		hero.addEventListener(
			'error',
			function (event) {
				if (event.target.tagName !== 'VIDEO') {
					return;
				}

				var slide = event.target.closest('.fr-hero__slide');
				if (slide && slides.indexOf(slide) === index) {
					schedule();
				}
			},
			true
		);

		/*
		 * The backstop above is first armed while the clip is still loading, so
		 * it can only guess at the length. Once the real duration is known,
		 * re-arm against it.
		 */
		hero.addEventListener(
			'loadedmetadata',
			function (event) {
				if (event.target.tagName !== 'VIDEO') {
					return;
				}

				var slide = event.target.closest('.fr-hero__slide');
				if (slide && slides.indexOf(slide) === index) {
					schedule();
				}
			},
			true
		);

		if (!single) {
			var prev = hero.querySelector('[data-fr-hero-prev]');
			var next = hero.querySelector('[data-fr-hero-next]');

			if (prev) {
				prev.addEventListener('click', function () {
					go(index - 1);
				});
			}

			if (next) {
				next.addEventListener('click', function () {
					go(index + 1);
				});
			}

			dots.forEach(function (dot) {
				dot.addEventListener('click', function () {
					go(parseInt(dot.getAttribute('data-fr-hero-dot'), 10) || 0);
				});
			});

			if (playPause) {
				playPause.addEventListener('click', function () {
					setStopped(!stopped);
				});
			}

			// Hold while the pointer rests on the hero, so a banner someone is
			// reading does not slide away under them. Distinct from the button:
			// leaving resumes, the button does not.
			hero.addEventListener('mouseenter', clearTimer);
			hero.addEventListener('mouseleave', function () {
				if (!stopped) {
					schedule();
				}
			});

			hero.addEventListener('focusin', clearTimer);
			hero.addEventListener('focusout', function (event) {
				if (!hero.contains(event.relatedTarget) && !stopped) {
					schedule();
				}
			});

			// Nothing should be advancing in a tab nobody is looking at.
			document.addEventListener('visibilitychange', function () {
				if (document.hidden) {
					clearTimer();
				} else if (!stopped) {
					schedule();
				}
			});

			hero.addEventListener('keydown', function (event) {
				if (event.key === 'ArrowLeft') {
					event.preventDefault();
					go(index - 1);
				} else if (event.key === 'ArrowRight') {
					event.preventDefault();
					go(index + 1);
				}
			});

			// Swipe. Threshold in pixels, and the gesture is ignored unless it
			// is more horizontal than vertical, so scrolling the page past the
			// hero never flicks a slide.
			var startX = 0;
			var startY = 0;
			var tracking = false;
			var swiped = false;

			hero.addEventListener(
				'pointerdown',
				function (event) {
					if (event.pointerType === 'mouse') {
						return;
					}
					tracking = true;
					swiped = false;
					startX = event.clientX;
					startY = event.clientY;
				},
				{ passive: true }
			);

			hero.addEventListener(
				'pointerup',
				function (event) {
					if (!tracking) {
						return;
					}
					tracking = false;

					var dx = event.clientX - startX;
					var dy = event.clientY - startY;

					if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) {
						swiped = true;
						go(dx < 0 ? index + 1 : index - 1);
					}
				},
				{ passive: true }
			);

			// The browser took the gesture over (a vertical scroll that started
			// on the hero). No pointerup follows, so drop the half-tracked swipe.
			hero.addEventListener(
				'pointercancel',
				function () {
					tracking = false;
				},
				{ passive: true }
			);

			/*
			 * A slide is usually a link, and a swipe ends in a click as far as
			 * the browser is concerned — so without this, thumbing through the
			 * banners on a phone navigates off to whichever category the slide
			 * happened to point at. Swallow the click that follows a swipe; a
			 * genuine tap never sets the flag.
			 */
			hero.addEventListener(
				'click',
				function (event) {
					if (swiped) {
						event.preventDefault();
						event.stopPropagation();
						swiped = false;
					}
				},
				true
			);

			// Reduced motion: land on the first slide and leave it there until
			// the visitor asks for movement.
			if (calm.matches) {
				setStopped(true);
			}
		}

		// Re-resolve on a breakpoint crossing, so rotating a phone or dragging a
		// window across the threshold swaps to the other shape.
		var onBreakpoint = function () {
			slides.forEach(resolveMedia);

			var video = videoIn(slides[index]);
			if (video && !stopped) {
				var playing = video.play();
				if (playing && playing.catch) {
					playing.catch(function () {});
				}
			}
		};

		if (narrow.addEventListener) {
			narrow.addEventListener('change', onBreakpoint);
		} else if (narrow.addListener) {
			narrow.addListener(onBreakpoint);
		}

		/*
		 * Backstop for the listener above. A matchMedia change does not reliably
		 * reach a listener in every context — an orientation change can land as
		 * a plain resize — and a miss here means a phone showing the wide
		 * artwork, which is the one failure the whole two-shape arrangement
		 * exists to prevent. Re-resolving is idempotent and only touches slides
		 * that actually need it, so running it on both signals costs nothing.
		 */
		var resizeTimer = null;
		window.addEventListener('resize', function () {
			window.clearTimeout(resizeTimer);
			resizeTimer = window.setTimeout(onBreakpoint, 200);
		});

		slides.forEach(resolveMedia);
		hero.classList.add('is-ready');
		go(0);
	});

	window.frObserveBoxes = function (root) {
		var scope = root || document;
		var boxes = scope.querySelectorAll('.fr-card, .fr-bento__tile, .fr-break');
		if (!boxes.length) {
			return;
		}
		document.documentElement.classList.add('fr-anim-ready');

		var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		if (reduceMotion || !('IntersectionObserver' in window)) {
			boxes.forEach(function (box) {
				box.classList.add('is-revealed');
			});
			return;
		}

		var observer = new IntersectionObserver(
			function (entries, obs) {
				var batch = 0;
				entries.forEach(function (entry) {
					if (!entry.isIntersecting) {
						return;
					}
					var el = entry.target;
					if (!el.classList.contains('is-revealed')) {
						el.style.setProperty('--fr-stagger', ((batch % 4) * 55) + 'ms');
						el.classList.add('is-revealed');
						batch++;
					}
					obs.unobserve(el);
				});
			},
			{ threshold: 0.06, rootMargin: '0px 0px -24px 0px' }
		);

		boxes.forEach(function (box) {
			if (!box.classList.contains('is-revealed')) {
				observer.observe(box);
			}
		});
	};

	window.frObserveBoxes(document);
})();
