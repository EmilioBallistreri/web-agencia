/**
 * Head Brand Partner - Digital Agency Scripts
 * Handles Sticky Navbar, Active Navigation Spy, Filter Tabs, Service Selection,
 * Contact Form Validation & WhatsApp Direct URL generator.
 */

document.addEventListener('DOMContentLoaded', () => {
  // 1. Sticky Navigation on Scroll
  const siteHeader = document.getElementById('siteHeader');
  const scrollThreshold = 40;

  const handleScrollHeader = () => {
    if (window.scrollY > scrollThreshold) {
      siteHeader.classList.add('scrolled');
    } else {
      siteHeader.classList.remove('scrolled');
    }
  };

  window.addEventListener('scroll', handleScrollHeader, { passive: true });
  handleScrollHeader();

  // 2. Mobile Menu Toggle
  const mobileMenuBtn = document.getElementById('mobileMenuBtn');
  const navLinks = document.getElementById('navLinks');
  let closeMobileMenu = () => {};

  if (mobileMenuBtn && navLinks) {
    const toggleMenu = (forceState) => {
      const willOpen = typeof forceState === 'boolean' 
        ? forceState 
        : !navLinks.classList.contains('open');

      mobileMenuBtn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
      mobileMenuBtn.classList.toggle('active', willOpen);
      navLinks.classList.toggle('open', willOpen);
      document.body.classList.toggle('nav-open', willOpen);
    };

    closeMobileMenu = () => toggleMenu(false);

    mobileMenuBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleMenu();
    });

    // Close mobile menu on link click
    navLinks.querySelectorAll('a').forEach(link => {
      link.addEventListener('click', () => {
        toggleMenu(false);
      });
    });

    // Close when clicking outside header
    document.addEventListener('click', (e) => {
      if (navLinks.classList.contains('open') && !siteHeader.contains(e.target)) {
        toggleMenu(false);
      }
    });

    // Close on Escape key
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && navLinks.classList.contains('open')) {
        toggleMenu(false);
      }
    });
  }

  // 3. Active Link Scroll Spy (only updates when a matching nav link exists)
  const sections = document.querySelectorAll('section[id]');
  const navItems = document.querySelectorAll('.nav-link');

  const highlightNavOnScroll = () => {
    const scrollPos = window.scrollY + 130;
    let activeId = null;

    sections.forEach(sec => {
      const top = sec.offsetTop;
      const height = sec.offsetHeight;
      const id = sec.getAttribute('id');

      if (scrollPos >= top && scrollPos < top + height) {
        const hasMatch = Array.from(navItems).some(item => item.getAttribute('href') === `#${id}`);
        if (hasMatch) activeId = id;
      }
    });

    if (activeId) {
      navItems.forEach(item => {
        item.classList.toggle('active', item.getAttribute('href') === `#${activeId}`);
      });
    }
  };

  window.addEventListener('scroll', highlightNavOnScroll, { passive: true });
  highlightNavOnScroll();

  // 4. Services Filter Tabs
  const filterBtns = document.querySelectorAll('.service-tab-btn');
  const serviceCards = document.querySelectorAll('.service-card');

  filterBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      filterBtns.forEach(b => {
        const isActive = b === btn;
        b.classList.toggle('active', isActive);
        b.setAttribute('aria-selected', isActive ? 'true' : 'false');
      });

      const filterValue = btn.getAttribute('data-filter');

      serviceCards.forEach(card => {
        const cardCategory = card.getAttribute('data-category');
        if (filterValue === 'all' || cardCategory === filterValue) {
          card.style.display = 'flex';
          card.classList.add('is-revealed');
        } else {
          card.style.display = 'none';
        }
      });
    });
  });

  // 5. Pre-select Service in Contact Form when clicking "Solicitar" on a service card
  const serviceSelectInput = document.getElementById('contactService');
  const serviceCtas = document.querySelectorAll('[data-service-select]');

  serviceCtas.forEach(cta => {
    cta.addEventListener('click', (e) => {
      const selectedService = cta.getAttribute('data-service-select');
      if (serviceSelectInput && selectedService) {
        serviceSelectInput.value = selectedService;
      }
    });
  });

  // 6. Interactive Contact Form & WhatsApp Generator
  const agencyContactForm = document.getElementById('agencyContactForm');
  const formStatusMsg = document.getElementById('formStatusMsg');
  const sendDirectWhatsAppBtn = document.getElementById('sendDirectWhatsAppBtn');

  // WhatsApp Agency Phone Number (Argentina format: +54 9 351 355-9835)
  const AGENCY_WHATSAPP_PHONE = '5493513559835';

  /**
   * Helper to construct WhatsApp URL from Form Data
   */
  const buildWhatsAppMessage = () => {
    const name = document.getElementById('contactName')?.value.trim() || 'No especificado';
    const company = document.getElementById('contactCompany')?.value.trim() || 'No especificada';
    const email = document.getElementById('contactEmail')?.value.trim() || 'No especificado';
    const phone = document.getElementById('contactPhone')?.value.trim() || 'No especificado';
    const service = document.getElementById('contactService')?.value || 'Consulta General';
    const message = document.getElementById('contactMessage')?.value.trim() || 'Hola, me gustaría recibir más información.';

    const text = `*Nueva Consulta - Head Brand Partner*\n` +
                 `👤 *Nombre:* ${name}\n` +
                 `🏢 *Empresa:* ${company}\n` +
                 `📧 *Email:* ${email}\n` +
                 `📱 *Teléfono:* ${phone}\n` +
                 `🎯 *Servicio:* ${service}\n` +
                 `💬 *Mensaje:* ${message}`;

    return `https://wa.me/${AGENCY_WHATSAPP_PHONE}?text=${encodeURIComponent(text)}`;
  };

  // Button: Send via WhatsApp immediately
  if (sendDirectWhatsAppBtn) {
    sendDirectWhatsAppBtn.addEventListener('click', () => {
      const url = buildWhatsAppMessage();
      window.open(url, '_blank', 'noopener,noreferrer');
    });
  }

  // Form Submit Handler con envío real a DonWeb vía enviar.php
  if (agencyContactForm) {
    agencyContactForm.addEventListener('submit', async (e) => {
      e.preventDefault();

      // Basic validation
      const name = document.getElementById('contactName')?.value.trim();
      const company = document.getElementById('contactCompany')?.value.trim();
      const email = document.getElementById('contactEmail')?.value.trim();
      const phone = document.getElementById('contactPhone')?.value.trim();
      const service = document.getElementById('contactService')?.value;
      const message = document.getElementById('contactMessage')?.value.trim();

      if (!name || !company || !email || !phone || !service || !message) {
        showStatus('Por favor completá todos los campos requeridos marcados con (*).', 'error');
        return;
      }

      // Email format check
      const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailPattern.test(email)) {
        showStatus('Por favor ingresá una dirección de correo electrónico válida.', 'error');
        return;
      }

      const submitBtn = document.getElementById('submitFormBtn');
      const originalBtnHtml = submitBtn.innerHTML;

      // Estado de carga visual
      submitBtn.disabled = true;
      submitBtn.innerHTML = '<span>Enviando consulta...</span>';

      try {
        const formData = new FormData(agencyContactForm);
        const response = await fetch('enviar.php', {
          method: 'POST',
          body: formData
        });

        const result = await response.json();

        if (response.ok && result.success) {
          showStatus(result.message, 'success');
          agencyContactForm.reset();
        } else {
          showStatus(result.message || 'No fue posible enviar tu consulta en este momento.', 'error');
        }
      } catch (err) {
        // En caso de probar localmente en la PC (sin servidor PHP activo) o error de conexión
        console.warn('Error en la comunicación con enviar.php:', err);
        showStatus('Aviso: Para enviar correos reales, el sitio debe estar alojado en el servidor de DonWeb (o con un entorno PHP activo). También podés enviarnos tu consulta directamente por WhatsApp.', 'error');
      } finally {
        submitBtn.disabled = false;
        submitBtn.innerHTML = originalBtnHtml;
      }
    });
  }

  function showStatus(msg, type) {
    if (!formStatusMsg) return;
    formStatusMsg.textContent = msg;
    formStatusMsg.className = `form-status ${type}`;
    formStatusMsg.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  // 7. Interactive Device Showcase (Laptop + Smartphone synced live preview)
  const deviceShowcase = document.getElementById('deviceShowcase');
  if (deviceShowcase) {
    const modeBtns = deviceShowcase.querySelectorAll('.showcase-mode-btn');
    const laptopSlides = deviceShowcase.querySelectorAll('.laptop-slide');
    const phoneSlides = deviceShowcase.querySelectorAll('.phone-slide');
    const progressFill = document.getElementById('showcaseProgressFill');
    const toastTitle = document.getElementById('toastTitle');
    const toastMeta = document.getElementById('toastMeta');
    const toastStatus = document.getElementById('toastStatus');

    const toastContent = [
      {
        title: 'Gabriel Rojas',
        meta: 'Jueves 16 de diciembre · 12:30 a 13:30',
        status: 'Turno Reservado'
      },
      {
        title: 'Nueva Reseña 5 ★',
        meta: 'Perfil Google Maps · Display Activo',
        status: 'Reputación Verificada'
      },
      {
        title: 'Web + Instagram',
        meta: 'Diseño customizado · Actualización Mensual',
        status: 'Presencia Optimizada'
      }
    ];

    const SLIDE_DURATION = 5500;
    let currentSlide = 0;
    let autoPlayTimer = null;
    let isHovered = false;

    const restartProgressBar = () => {
      if (!progressFill) return;
      progressFill.style.transition = 'none';
      progressFill.style.width = '0%';
      // Force reflow so transition restarts cleanly
      void progressFill.offsetWidth;
      if (!isHovered) {
        progressFill.style.transition = `width ${SLIDE_DURATION}ms linear`;
        progressFill.style.width = '100%';
      }
    };

    const setActiveSlide = (index) => {
      currentSlide = index % modeBtns.length;

      modeBtns.forEach((btn, i) => {
        const isActive = i === currentSlide;
        btn.classList.toggle('active', isActive);
        btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
      });

      laptopSlides.forEach((slide, i) => {
        slide.classList.toggle('active', i === currentSlide);
      });

      phoneSlides.forEach((slide, i) => {
        slide.classList.toggle('active', i === currentSlide);
      });

      const info = toastContent[currentSlide];
      if (info && toastTitle && toastMeta && toastStatus) {
        toastTitle.textContent = info.title;
        toastMeta.textContent = info.meta;
        toastStatus.textContent = info.status;
      }

      restartProgressBar();
    };

    const startAutoPlay = () => {
      clearInterval(autoPlayTimer);
      restartProgressBar();
      autoPlayTimer = setInterval(() => {
        if (!isHovered) {
          setActiveSlide(currentSlide + 1);
        }
      }, SLIDE_DURATION);
    };

    modeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.getAttribute('data-demo-slide'), 10);
        if (!Number.isNaN(idx)) {
          setActiveSlide(idx);
          startAutoPlay();
        }
      });
    });

    deviceShowcase.addEventListener('mouseenter', () => {
      isHovered = true;
      clearInterval(autoPlayTimer);
      if (progressFill) {
        const computedWidth = window.getComputedStyle(progressFill).width;
        progressFill.style.transition = 'none';
        progressFill.style.width = computedWidth;
      }
    });

    deviceShowcase.addEventListener('mouseleave', () => {
      isHovered = false;
      startAutoPlay();
    });

    setActiveSlide(0);
    startAutoPlay();
  }

  // 8. Rubros Filter Tabs on Presencia Local Landing Page
  const rubroTabBtns = document.querySelectorAll('[data-rubro-tab]');
  const rubroGroups = document.querySelectorAll('[data-rubro-group]');

  if (rubroTabBtns.length && rubroGroups.length) {
    rubroTabBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        const selected = btn.getAttribute('data-rubro-tab');
        rubroTabBtns.forEach(b => {
          const active = b === btn;
          b.classList.toggle('active', active);
          b.setAttribute('aria-selected', active ? 'true' : 'false');
        });

        rubroGroups.forEach(group => {
          const groupKey = group.getAttribute('data-rubro-group');
          const show = selected === 'all' || groupKey === selected;
          group.classList.toggle('is-hidden', !show);
        });
      });
    });
  }

  // 9. FAQ Accordion (Desplegable)
  const faqItems = document.querySelectorAll('#faqAccordion .faq-item');
  if (faqItems.length) {
    faqItems.forEach(item => {
      const trigger = item.querySelector('.faq-trigger');
      const panel = item.querySelector('.faq-panel');
      if (!trigger || !panel) return;

      trigger.addEventListener('click', () => {
        const isOpen = item.classList.contains('open');

        // Close others for a clean accordion feel
        faqItems.forEach(other => {
          if (other !== item) {
            other.classList.remove('open');
            const otherBtn = other.querySelector('.faq-trigger');
            const otherPanel = other.querySelector('.faq-panel');
            if (otherBtn) otherBtn.setAttribute('aria-expanded', 'false');
            if (otherPanel) otherPanel.style.maxHeight = null;
          }
        });

        item.classList.toggle('open', !isOpen);
        trigger.setAttribute('aria-expanded', !isOpen ? 'true' : 'false');
        panel.style.maxHeight = !isOpen ? `${panel.scrollHeight}px` : null;
      });
    });

    // Keep open FAQ panel height accurate on orientation change / resize
    window.addEventListener('resize', () => {
      faqItems.forEach(item => {
        if (item.classList.contains('open')) {
          const panel = item.querySelector('.faq-panel');
          if (panel) panel.style.maxHeight = `${panel.scrollHeight}px`;
        }
      });
    });
  }

  // 10. Turnero Interactivo (Presencia Local 3 pasos / Home General 4 pasos)
  const inlineTurneroMount = document.getElementById('inlineTurneroMount');
  const modalTurneroMount = document.getElementById('modalTurneroMount');
  const agendaModal = document.getElementById('agendaModal');
  const agendaModalDialog = agendaModal?.querySelector('.agenda-modal-dialog');
  const openAgendaBtns = document.querySelectorAll('[data-open-agenda]');
  const closeAgendaBtn = document.getElementById('closeAgendaModal');

  let modalWidget = null;
  let closeAgendaModal = () => {};

  const syncModalHeaderState = (stepInfo) => {
    if (!agendaModalDialog || !stepInfo) return;
    agendaModalDialog.classList.toggle('is-step-compact', stepInfo.stage === 'details');
    agendaModalDialog.classList.toggle('is-step-confirmed', stepInfo.stage === 'confirm');
  };

  if (inlineTurneroMount && window.HbpBookingWidget) {
    const inlineMode = inlineTurneroMount.getAttribute('data-turnero-mode') || 'general';
    new window.HbpBookingWidget(inlineTurneroMount, {
      instanceId: 'inlineTurnero',
      mode: inlineMode
    });
  }

  if (agendaModal) {
    let lastFocusedTrigger = null;

    closeAgendaModal = () => {
      agendaModal.classList.remove('open');
      agendaModal.setAttribute('aria-hidden', 'true');
      document.body.classList.remove('modal-open');
      if (lastFocusedTrigger && typeof lastFocusedTrigger.focus === 'function') {
        lastFocusedTrigger.focus();
      }
    };

    if (modalTurneroMount && window.HbpBookingWidget) {
      const modalMode = modalTurneroMount.getAttribute('data-turnero-mode') || 'general';
      modalWidget = new window.HbpBookingWidget(modalTurneroMount, {
        instanceId: 'modalTurnero',
        mode: modalMode,
        onStepChange: syncModalHeaderState,
        onClose: closeAgendaModal
      });
    }

    const openAgendaModal = (triggerEl) => {
      lastFocusedTrigger = triggerEl || document.activeElement;
      closeMobileMenu();
      if (modalWidget && modalWidget.getCurrentStage() === 'confirm') {
        modalWidget.resetToStart();
      } else if (modalWidget) {
        modalWidget.store.syncPublicFromServer().then(() => {
          if (modalWidget.getCurrentStage() === 'datetime') {
            modalWidget.ensureDefaultAvailableDate();
          }
          modalWidget.render();
        });
      }
      agendaModal.classList.add('open');
      agendaModal.setAttribute('aria-hidden', 'false');
      document.body.classList.add('modal-open');
      closeAgendaBtn?.focus();
    };

    openAgendaBtns.forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        openAgendaModal(btn);
      });
    });

    closeAgendaBtn?.addEventListener('click', closeAgendaModal);

    agendaModal.addEventListener('click', (e) => {
      if (e.target === agendaModal) closeAgendaModal();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && agendaModal.classList.contains('open')) {
        closeAgendaModal();
      }
    });
  }

  // 11. Subtle Reveal Animation on Scroll using IntersectionObserver
  const revealElements = document.querySelectorAll(
    '.service-card, .plan-vertical-card, .turnero-journey-card, .pain-review-card, .work-step-card, .fit-card, .methodology-card, .client-logo-card, .testimonial-card'
  );

  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-revealed');
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.08, rootMargin: '0px 0px -24px 0px' });

    revealElements.forEach(el => {
      el.classList.add('reveal-ready');
      observer.observe(el);
    });
  }
});
