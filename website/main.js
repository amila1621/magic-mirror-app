/* Magic Mirror — Marketing Site JS */
(function () {
  'use strict';

  const NAV_H = 72;

  /* ===== NAV SCROLL ===== */
  const nav = document.querySelector('.site-nav');
  if (nav) {
    const onScroll = () => {
      if (window.scrollY > 20) {
        nav.classList.add('scrolled');
      } else {
        nav.classList.remove('scrolled');
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  /* ===== MOBILE MENU ===== */
  const toggle = document.querySelector('.nav-toggle');
  const drawer = document.querySelector('.nav-drawer');
  if (toggle && drawer) {
    toggle.addEventListener('click', () => {
      const open = drawer.classList.toggle('open');
      toggle.classList.toggle('open', open);
      document.body.style.overflow = open ? 'hidden' : '';
      toggle.setAttribute('aria-expanded', open);
    });

    // Close on outside click
    document.addEventListener('click', (e) => {
      if (drawer.classList.contains('open') && !nav.contains(e.target)) {
        drawer.classList.remove('open');
        toggle.classList.remove('open');
        document.body.style.overflow = '';
        toggle.setAttribute('aria-expanded', 'false');
      }
    });

    // Close on Escape
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && drawer.classList.contains('open')) {
        drawer.classList.remove('open');
        toggle.classList.remove('open');
        document.body.style.overflow = '';
        toggle.setAttribute('aria-expanded', 'false');
      }
    });

    // Close when a drawer link is clicked
    drawer.querySelectorAll('a').forEach((a) => {
      a.addEventListener('click', () => {
        drawer.classList.remove('open');
        toggle.classList.remove('open');
        document.body.style.overflow = '';
      });
    });
  }

  /* ===== ACTIVE NAV LINK ===== */
  const path = window.location.pathname;
  const filename = path.split('/').pop() || 'index.html';
  document.querySelectorAll('.nav-link').forEach((link) => {
    const href = (link.getAttribute('href') || '').split('#')[0].split('/').pop() || 'index.html';
    if (href === filename || (filename === '' && href === 'index.html')) {
      link.classList.add('active');
    }
  });

  /* ===== INTERSECTION OBSERVER (scroll animations) ===== */
  const animItems = document.querySelectorAll('.animate-on-scroll');
  if (animItems.length) {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12 }
    );
    animItems.forEach((el) => observer.observe(el));
  }

  /* ===== SMOOTH ANCHOR SCROLL ===== */
  document.querySelectorAll('a[href^="#"]').forEach((anchor) => {
    anchor.addEventListener('click', (e) => {
      const id = anchor.getAttribute('href').slice(1);
      const target = document.getElementById(id);
      if (!target) return;
      e.preventDefault();
      const top = target.getBoundingClientRect().top + window.scrollY - NAV_H - 16;
      window.scrollTo({ top, behavior: 'smooth' });
    });
  });

  /* ===== STAT COUNTER ANIMATION ===== */
  function animateCounter(el) {
    const raw = el.dataset.target || el.textContent;
    const suffix = el.dataset.suffix || '';
    const target = parseFloat(raw.replace(/[^0-9.]/g, ''));
    const isDecimal = raw.includes('.');
    const duration = 1500;
    const start = performance.now();

    const step = (now) => {
      const elapsed = now - start;
      const progress = Math.min(elapsed / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3); // ease-out cubic
      const value = eased * target;

      el.textContent = isDecimal
        ? value.toFixed(1) + suffix
        : Math.round(value).toLocaleString() + suffix;

      if (progress < 1) requestAnimationFrame(step);
    };

    requestAnimationFrame(step);
  }

  const counters = document.querySelectorAll('.stat-num[data-target]');
  if (counters.length) {
    const counterObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            animateCounter(entry.target);
            counterObserver.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.5 }
    );
    counters.forEach((el) => counterObserver.observe(el));
  }

  /* ===== CONTACT FORM ===== */
  const form = document.getElementById('contact-form');
  if (form) {
    const successEl = document.getElementById('form-success');

    function showError(group, msg) {
      group.classList.add('has-error');
      const err = group.querySelector('.form-error');
      if (err) err.textContent = msg;
    }

    function clearError(group) {
      group.classList.remove('has-error');
    }

    function validateEmail(v) {
      return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
    }

    // Real-time clear on input
    form.querySelectorAll('.form-input, .form-textarea, .form-select').forEach((input) => {
      input.addEventListener('input', () => {
        clearError(input.closest('.form-group'));
      });
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      let valid = true;

      const nameGroup  = form.querySelector('[data-field="name"]');
      const emailGroup = form.querySelector('[data-field="email"]');
      const msgGroup   = form.querySelector('[data-field="message"]');
      const subjectEl  = form.querySelector('#subject');
      const submitBtn  = form.querySelector('.form-submit');

      const name    = nameGroup.querySelector('input').value.trim();
      const email   = emailGroup.querySelector('input').value.trim();
      const message = msgGroup.querySelector('textarea').value.trim();
      const subject = subjectEl ? subjectEl.options[subjectEl.selectedIndex].text : 'General Inquiry';

      if (!name)                           { showError(nameGroup,  'Please enter your name.');                    valid = false; }
      if (!email || !validateEmail(email)) { showError(emailGroup, 'Please enter a valid email address.');        valid = false; }
      if (message.length < 20)            { showError(msgGroup,   'Message must be at least 20 characters.');    valid = false; }

      if (!valid) return;

      // Disable button and show loading state
      submitBtn.disabled = true;
      submitBtn.textContent = 'Sending…';

      try {
        const res = await fetch('https://api.magicmirror.live/api/v1/contact/', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name, email, subject, message, honeypot: '' }),
        });

        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.detail || 'Something went wrong. Please try again.');
        }

        // Success
        form.style.display = 'none';
        if (successEl) {
          successEl.classList.add('visible');
          successEl.style.display = 'block';
        }
      } catch (err) {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Send Message';
        showError(msgGroup, err.message || 'Unable to send right now. Email us directly at contact@magicmirror.live');
      }
    });
  }
})();
