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

  // 3. Active Link Scroll Spy
  const sections = document.querySelectorAll('section[id], header[id]');
  const navItems = document.querySelectorAll('.nav-link');

  const highlightNavOnScroll = () => {
    const scrollPos = window.scrollY + 120;

    sections.forEach(sec => {
      const top = sec.offsetTop;
      const height = sec.offsetHeight;
      const id = sec.getAttribute('id');

      if (scrollPos >= top && scrollPos < top + height) {
        navItems.forEach(item => {
          item.classList.remove('active');
          if (item.getAttribute('href') === `#${id}`) {
            item.classList.add('active');
          }
        });
      }
    });
  };

  window.addEventListener('scroll', highlightNavOnScroll, { passive: true });

  // 4. Services Filter Tabs
  const filterBtns = document.querySelectorAll('.service-tab-btn');
  const serviceCards = document.querySelectorAll('.service-card');

  filterBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      filterBtns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');

      const filterValue = btn.getAttribute('data-filter');

      serviceCards.forEach(card => {
        const cardCategory = card.getAttribute('data-category');
        if (filterValue === 'all' || cardCategory === filterValue) {
          card.style.display = 'flex';
          card.style.opacity = '1';
          card.style.transform = 'translateY(0)';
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

  // 8. Subtle Reveal Animation on Scroll using IntersectionObserver
  const revealElements = document.querySelectorAll('.service-card, .plan-vertical-card, .turnero-journey-card, .methodology-card, .client-logo-card, .testimonial-card');

  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersectObserver ? entry.isIntersecting : true) {
          entry.target.style.transition = 'opacity 0.6s ease, transform 0.6s ease';
          entry.target.style.opacity = '1';
          entry.target.style.transform = 'translateY(0)';
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.1 });

    revealElements.forEach(el => {
      el.style.opacity = '0';
      el.style.transform = 'translateY(20px)';
      observer.observe(el);
    });
  }
});
