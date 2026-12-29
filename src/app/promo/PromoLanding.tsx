'use client';

/* eslint-disable @next/next/no-img-element */
import Link from 'next/link';
import {
  useCallback, useEffect, useMemo, useRef, useState,
} from 'react';
import { appStoreRedeemUrl, playRedeemUrl } from '@/config/stores';
import { reportPromoFault } from '@/lib/promo/fault';
import { trackPromoEvent } from '@/lib/analytics';
import type { PromoOutcome } from '@/lib/analytics';
import {
  CAMPAIGN_COPY, CHANNEL_COPY, COMMON_TERMS, STORE_ELIGIBILITY,
} from '@/lib/promo/campaign-copy';
import type {
  PromoAssignment, PromoChannel, PromoError, PromoOffer, PromoState, PromoStore,
} from '@/lib/promo/contract';
import { parseInvitationFragment } from '@/lib/promo/contract';
import { renewalText, shortDeadline, STORE_NAMES } from '@/lib/promo/format';
import { TurnstileBox } from './TurnstileBox';
import styles from './promo.module.css';

type Props = {
  live: boolean;
  channel: PromoChannel;
  suggestedStore: PromoStore | null;
  siteKey: string;
  demo: string | null;
  telegramUrl: string | null;
};

type View = 'loading' | 'failed' | 'offer' | 'opening' | 'coupon' | 'guide' | 'has_pro';

const ASSET = '/promo';

const MESSAGES: Partial<Record<PromoError, string>> = {
  captcha_failed: 'No pudimos confirmar que eres una persona. Inténtalo otra vez.',
  busy: 'Hay muchas personas abriendo su regalo. Espera unos segundos y vuelve a intentarlo.',
  network_limit: 'Ya se abrieron varios regalos desde esta red. Inténtalo más tarde.',
  unavailable: 'No pudimos abrir tu regalo en este momento. Tu lugar no se perdió: inténtalo de nuevo.',
  invalid_request: 'Algo no salió bien. Recarga la página e inténtalo de nuevo.',
  bad_origin: 'Abre esta página directamente en sismosmx.app e inténtalo de nuevo.',
  terms_changed: 'Las condiciones se actualizaron. Revísalas y vuelve a abrir tu regalo.',
};

const CLOSED: Record<string, { seal: string; title: string; text: string }> = {
  invitation_unavailable: {
    seal: 'Invitación personal',
    title: 'Vuelve a abrir tu invitación',
    text: 'Usa el enlace original de la notificación. Si ya abriste el regalo, vuelve al navegador donde recibiste tu código.',
  },
  exhausted: { seal: 'Promoción finalizada', title: 'Se agotaron los códigos', text: 'Nos alegra que seas parte de esta comunidad. Gracias por acompañarnos.' },
  ended: { seal: 'Promoción finalizada', title: 'Este regalo ya terminó', text: 'Gracias por acompañarnos. Tus avisos sísmicos siguen funcionando igual.' },
  paused: { seal: 'En pausa', title: 'Volvemos en un momento', text: 'Pausamos la entrega de regalos. Si ya tienes un código, sigue siendo tuyo.' },
  not_started: { seal: 'Muy pronto', title: 'Todavía no abrimos los regalos', text: 'Vuelve más tarde desde el mismo enlace.' },
};

const OUTCOMES: Partial<Record<PromoError, PromoOutcome>> = {
  exhausted: 'exhausted', ended: 'ended', paused: 'paused', not_started: 'not_started', captcha_failed: 'captcha_failed', busy: 'busy',
};

function closedReason(state: PromoState, offers: PromoOffer[]): string | null {
  if (state.campaign.state === 'scheduled') return 'not_started';
  if (state.campaign.state === 'paused') return 'paused';
  if (state.campaign.state === 'ended') return 'ended';
  if (offers.length === 0 || offers.every((offer) => offer.state === 'exhausted')) return 'exhausted';
  if (offers.every((offer) => offer.state !== 'available')) return 'paused';
  return null;
}

function newAttemptId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const random = crypto.getRandomValues(new Uint8Array(32));
  let index = 0;
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (letter) => {
    const byte = random[index];
    index += 1;
    return (letter === 'x' ? byte % 16 : 8 + (byte % 4)).toString(16);
  });
}

function Scene({ available }: { available: boolean }) {
  return (
    <div className={styles.scene} aria-hidden="true">
      <img className={styles.backdrop} src={`${ASSET}/backdrop.svg`} alt="" />
      <img className={styles.stars} src={`${ASSET}/sky-stars.svg`} alt="" />
      <img className={styles.snowfall} src={`${ASSET}/snowfall.svg`} alt="" />
      <img className={styles.firOuterLeft} src={`${ASSET}/outer-left-fir.svg`} alt="" />
      <img className={styles.firOuterRight} src={`${ASSET}/outer-right-fir.svg`} alt="" />
      <img className={styles.firLeft} src={`${ASSET}/left-main-fir.svg`} alt="" />
      <img className={styles.firRight} src={`${ASSET}/right-main-fir.svg`} alt="" />
      <img className={styles.banks} src={`${ASSET}/snow-banks.svg`} alt="" />
      <img className={styles.parcelGold} src={`${ASSET}/gold-parcel.svg`} alt="" />
      <img className={styles.parcelViolet} src={`${ASSET}/violet-parcel.svg`} alt="" />
      <div className={styles.present} data-available={available}>
        <img className={styles.box} src={`${ASSET}/main-present.svg`} alt="" />
        <div className={styles.lid}>
          <img className={styles.cap} src={`${ASSET}/main-present.svg`} alt="" />
          <img className={styles.bow} src={`${ASSET}/ribbon-bow.svg`} alt="" />
          <img className={styles.tag} src={`${ASSET}/gift-tag.svg`} alt="" />
        </div>
      </div>
      <img className={styles.foreSnow} src={`${ASSET}/foreground-snow.svg`} alt="" />
    </div>
  );
}

function PlayGuide({ step, trial }: { step: number; trial: string }) {
  const slides = [
    {
      title: 'Abre Google Play',
      text: 'En tu regalo, toca “Canjear en Google Play”. Si te pide el código, pégalo y toca “Canjear”. Si ya ves la prueba, sigue al paso 2.',
      image: <img src={`${ASSET}/guide/play-redeem.png`} width="676" height="638" alt="Campo Ingresar código y botón Canjear en Google Play" />,
    },
    {
      title: 'Revisa la prueba gratis',
      text: 'Toca “Continuar” y revisa la fecha y el importe del primer cobro.',
      image: (
        <>
          {trial === '30 días' && (
            <img src={`${ASSET}/guide/play-trial.png`} width="672" height="109" alt="Prueba de 30 días para Sismos MX" />
          )}
          <img src={`${ASSET}/guide/play-continue.png`} width="676" height="359" alt="Aviso de renovación automática y botón Continuar" />
        </>
      ),
    },
    {
      title: 'Vuelve a Sismos MX',
      text: 'Después de confirmar la suscripción, toca “Abrir” en Google Play. Si aún no ves Pro, toca “Restaurar compras” en la pantalla de Pro.',
      image: <img src={`${ASSET}/guide/play-open.png`} width="720" height="405" alt="Ficha de Sismos MX en Google Play con el botón Abrir a la derecha" />,
    },
  ];
  const slide = slides[step];
  return (
    <>
      <h1 className={styles.guideTitle}>{slide.title}</h1>
      <p className={styles.lead}>
        {slide.text}
        {step === 1 && (
          <strong className={styles.priceWarning}>
            Si Google Play indica un cobro hoy o no muestra la prueba gratis, no te suscribas.
          </strong>
        )}
      </p>
      <figure className={styles.playGuide}>
        <div>{slide.image}</div>
        <figcaption className={styles.caption}>Captura de Google Play · Android</figcaption>
      </figure>
      {step === 0 && (
        <details className={styles.details}>
          <summary>¿Se abrió la página de juegos?</summary>
          <p>
            Copia el código de tu regalo. En la app Google Play, toca tu perfil,
            “Pagos y suscripciones” y “Canjear código”.
          </p>
        </details>
      )}
      {step === 1 && (
        <details className={styles.details}>
          <summary>¿Te pide una forma de pago?</summary>
          <p>
            Google Play puede pedirla incluso para una prueba gratis. Si decides continuar,
            agrega tus datos solo en Google Play.
          </p>
          <figure className={styles.playGuide}>
            <div>
              <img src={`${ASSET}/guide/play-payment-title.png`} width="672" height="110" alt="Google Play indica que debes agregar una forma de pago" />
            </div>
          </figure>
        </details>
      )}
    </>
  );
}

export function PromoLanding({
  channel, suggestedStore, siteKey, demo, telegramUrl, live,
}: Props) {
  const [view, setView] = useState<View>('loading');
  const [state, setState] = useState<PromoState | null>(null);
  const [store, setStore] = useState<PromoStore>(suggestedStore ?? 'android');
  const [assignment, setAssignment] = useState<PromoAssignment | null>(null);
  const [closed, setClosed] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [token, setToken] = useState('');
  const [captchaRound, setCaptchaRound] = useState(0);
  const [demoChecked, setDemoChecked] = useState(false);
  const [step, setStep] = useState(0);
  const [copied, setCopied] = useState(false);
  const [otherStore, setOtherStore] = useState(false);
  const attemptId = useRef('');
  const invitation = useRef<string>();
  const entrySeen = useRef(false);
  const loadVersion = useRef(0);
  const query = useMemo(() => {
    const params = new URLSearchParams({ source: channel });
    if (demo) params.set('demo', demo);
    return params.toString();
  }, [channel, demo]);

  const load = useCallback(async () => {
    loadVersion.current += 1;
    const version = loadVersion.current;
    setView('loading');
    try {
      const response = await fetch(`/api/promo?${query}`, { cache: 'no-store', credentials: 'same-origin' });
      if (!response.ok) throw new Error('state');
      const next = await response.json() as PromoState;
      if (version !== loadVersion.current) return;
      if (next.mode === 'live' && channel === 'push') {
        next.offers = next.offers.filter((item) => item.store === 'android');
      }
      setState(next);
      if (next.assignment) {
        // Returning visitor: straight to the coupon, no animation, no wait.
        setAssignment(next.assignment);
        setStore(next.assignment.store);
        setView('coupon');
        if (next.mode === 'live') {
          trackPromoEvent('promo_view', {
            channel, assignment_channel: next.assignment.channel, store: next.assignment.store, state: 'coupon',
          });
        }
        return;
      }
      const reason = closedReason(next, next.offers)
        ?? (next.mode === 'live' && channel === 'push' && !invitation.current ? 'invitation_unavailable' : null);
      setClosed(reason);
      const open = next.offers.filter((offer) => offer.state === 'available').map((offer) => offer.store);
      const chosen = suggestedStore && open.includes(suggestedStore) ? suggestedStore : open[0] ?? suggestedStore ?? 'android';
      setStore(chosen);
      setView('offer');
      if (next.mode === 'live') {
        trackPromoEvent('promo_view', { channel, store: chosen, state: reason ? 'closed' : 'offer' });
      }
    } catch {
      if (version !== loadVersion.current) return;
      reportPromoFault('landing');
      setView('failed');
    }
  }, [channel, query, suggestedStore]);

  useEffect(() => {
    function capture() {
      const { hash, pathname, search } = window.location;
      const hasInvite = hash.startsWith('#invite=');
      // Keep the in-memory invitation through Strict Mode's second setup.
      if (entrySeen.current && !hasInvite) return;
      entrySeen.current = true;
      invitation.current = channel === 'push' && hasInvite ? parseInvitationFragment(hash) : undefined;
      if (hasInvite) window.history.replaceState(window.history.state, '', pathname + search);
      if (live) {
        let kind: 'public' | 'missing' | 'malformed' | 'personal' = 'public';
        if (channel === 'push') {
          kind = hasInvite ? 'malformed' : 'missing';
          if (invitation.current) kind = 'personal';
        }
        trackPromoEvent('promo_entry', { channel, link_kind: kind });
      }
      load();
    }
    capture();
    window.addEventListener('hashchange', capture);
    return () => window.removeEventListener('hashchange', capture);
  }, [channel, load, live]);

  const offer = state?.offers.find((item) => item.store === store && item.state === 'available') ?? null;
  const isDemo = state?.mode === 'demo';
  const storeName = STORE_NAMES[store];

  function reveal(next: PromoAssignment) {
    setAssignment(next);
    setStore(next.store);
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (next.result === 'recovered' || still) { setView('coupon'); return; }
    setView('opening');
    window.setTimeout(() => setView((current) => (current === 'opening' ? 'coupon' : current)), 2900);
  }

  async function openGift() {
    if (!state || !offer || busy) return;
    if (isDemo ? !demoChecked : !token) { setMessage('Marca la casilla para continuar.'); return; }
    if (!attemptId.current) {
      attemptId.current = newAttemptId();
      if (!isDemo) trackPromoEvent('promo_request', { channel, store });
    }
    setBusy(true);
    setMessage('');
    let captchaUnavailable = false;
    let error: PromoError = 'unavailable';
    try {
      const response = await fetch(`/api/promo?${query}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        cache: 'no-store',
        body: JSON.stringify({
          source: channel,
          store,
          termsVersion: state.campaign.termsVersion,
          attemptId: attemptId.current,
          captchaToken: token,
          ...(!isDemo && channel === 'push' && { invitation: invitation.current }),
        }),
      });
      captchaUnavailable = response.headers.get('X-Promo-Fault') === 'captcha';
      const data = await response.json().catch(() => null);
      if (response.ok && data && typeof data.code === 'string') {
        if (!isDemo) {
          trackPromoEvent('promo_claim', {
            channel: data.channel,
            entry_channel: channel,
            store: data.store,
            outcome: data.result === 'recovered' ? 'recovered' : 'assigned',
          });
        }
        setOtherStore(data.store !== store);
        reveal(data as PromoAssignment);
        return;
      }
      if (data && typeof data.error === 'string') error = data.error as PromoError;
    } catch {
      error = 'unavailable';
    } finally {
      setBusy(false);
      // A Turnstile token is single use: ask for a fresh one before any retry.
      setToken('');
      setCaptchaRound((round) => round + 1);
      setDemoChecked(false);
    }
    if (!isDemo && (captchaUnavailable || error === 'captcha_failed')) reportPromoFault('captcha');
    else if (!isDemo && error === 'unavailable') reportPromoFault('landing');
    if (!isDemo) trackPromoEvent('promo_claim', { channel, store, outcome: OUTCOMES[error] ?? 'error' });
    if (error === 'invitation_unavailable') {
      invitation.current = undefined;
      await load();
      return;
    }
    if (error === 'exhausted' || error === 'ended' || error === 'paused' || error === 'not_started' || error === 'not_found') {
      // Never celebrate: the gift was not assigned. Re-read the state to show what is still open.
      await load();
      return;
    }
    if (error === 'terms_changed') await load();
    setMessage(MESSAGES[error] ?? MESSAGES.unavailable ?? '');
  }

  async function copyCode() {
    if (!assignment) return;
    try {
      await navigator.clipboard.writeText(assignment.code);
      setCopied(true);
      if (!isDemo) trackPromoEvent('promo_copy', { channel: assignment.channel, entry_channel: channel, store: assignment.store });
    } catch {
      setCopied(false);
      setMessage('Mantén presionado el código para copiarlo.');
    }
  }

  const header = (
    <>
      {isDemo && <div className={styles.demoBanner}>Demo · Sin compras ni códigos reales</div>}
      <header className={styles.bar}>
        <span className={styles.brand}>
          <img src={`${ASSET}/brand.svg`} alt="" width={36} height={36} />
          Sismos MX
        </span>
        {view === 'offer' && !closed ? (
          <div className={styles.storeSwitch} role="group" aria-label="Elige tu tienda">
            {(['android', 'ios'] as const).map((item) => {
              const available = state?.offers.some((entry) => entry.store === item && entry.state === 'available');
              return (
                <button
                  key={item}
                  type="button"
                  aria-pressed={store === item}
                  disabled={!available || busy}
                  onClick={() => {
                    if (!isDemo && item !== store) trackPromoEvent('promo_store_change', { channel, store: item });
                    setStore(item);
                  }}
                >
                  {STORE_NAMES[item]}
                </button>
              );
            })}
          </div>
        ) : <span className={styles.storePill}>{storeName}</span>}
      </header>
    </>
  );

  if (view === 'loading') {
    return (
      <div className={styles.shell}>
        {header}
        <div className={styles.spinner} role="status" aria-label="Cargando" />
      </div>
    );
  }

  if (view === 'failed') {
    return (
      <div className={styles.shell}>
        {header}
        <div className={styles.pad}>
          <h1 className={styles.serifTitle}>No pudimos cargar tu regalo</h1>
          <p className={styles.lead}>Revisa tu conexión y vuelve a intentarlo.</p>
          <button type="button" className={styles.secondary} onClick={load}>Volver a intentar</button>
        </div>
      </div>
    );
  }

  if (view === 'has_pro') {
    return (
      <div className={styles.shell}>
        {header}
        <div className={styles.pad}>
          <h1 className={styles.serifTitle}>¡Gracias por apoyar a Sismos MX!</h1>
          <p className={styles.lead}>Gracias por dejar este regalo para alguien más.</p>
          <Link prefetch={false} className={styles.action} href="/">Volver a Sismos MX</Link>
          <p className={styles.farewell}>{CAMPAIGN_COPY.farewell}</p>
        </div>
      </div>
    );
  }

  if (view === 'opening' && assignment) {
    return (
      <div className={styles.shell}>
        {header}
        <section className={styles.opening} aria-live="polite">
          <h2>{CAMPAIGN_COPY.openingTitle}</h2>
          <p>{CAMPAIGN_COPY.openingGreeting}</p>
          <img className={styles.openingForest} src={`${ASSET}/opening-forest.png`} alt="" />
          <div className={styles.openingGlow} />
          <div className={styles.rays} />
          <img className={styles.openingGift} src={`${ASSET}/opening-box.png`} alt="" />
          <img className={styles.openingLid} src={`${ASSET}/opening-lid.png`} alt="" />
          <div className={styles.openingCoupon}>
            <small>SISMOS MX / PRO</small>
            {assignment.trialLabel}
            {' gratis'}
          </div>
        </section>
      </div>
    );
  }

  if ((view === 'coupon' || view === 'guide') && assignment) {
    const name = STORE_NAMES[assignment.store];
    const redeemUrl = assignment.store === 'android' ? playRedeemUrl(assignment.code) : appStoreRedeemUrl(assignment.code);
    if (view === 'guide') {
      const titles = ['Canjea tu código', 'Revisa la prueba gratis', 'Vuelve a Sismos MX'];
      const texts = [
        `Toca “Canjear” en ${name}. Si el campo está vacío, pega el código que guardaste.`,
        'Confirma solo si ves la prueba gratis y estás de acuerdo con la fecha y el importe del primer cobro.',
        'Abre la app. Si todavía no ves Pro, toca “Restaurar compras” en la pantalla de Pro.',
      ];
      const minis = [
        ['Canjear código', assignment.code, 'Canjear'],
        ['Sismos MX Pro', `${assignment.trialLabel} gratis · Después, ${renewalText(assignment)}`, 'Suscribirse'],
        ['Sismos MX Pro', 'Mi suscripción', 'Restaurar compras'],
      ];
      return (
        <div className={styles.shell}>
          {header}
          <section className={styles.step}>
            <div className={styles.stepCount}>{`PASO ${step + 1} DE 3`}</div>
            <div className={styles.dots} aria-hidden="true">
              {[0, 1, 2].map((item) => <i key={item} data-on={item <= step} />)}
            </div>
            {assignment.store === 'android' ? (
              <PlayGuide step={step} trial={assignment.trialLabel} />
            ) : (
              <>
                <h1 className={styles.guideTitle}>{titles[step]}</h1>
                <div className={styles.stage} aria-hidden="true">
                  <div className={styles.mini}>
                    <strong>{minis[step][0]}</strong>
                    <span>{minis[step][1]}</span>
                    <em>{minis[step][2]}</em>
                  </div>
                </div>
                <p className={styles.caption}>Pantalla de ejemplo</p>
                <p className={styles.lead}>{texts[step]}</p>
              </>
            )}
            <button
              type="button"
              className={styles.secondary}
              onClick={() => {
                if (step === 2) { setView('coupon'); return; }
                setStep(step + 1);
                if (!isDemo) trackPromoEvent('promo_guide', { channel: assignment.channel, entry_channel: channel, store: assignment.store, step: (step + 2) as 2 | 3 });
              }}
            >
              {step === 2 ? 'Volver a mi código' : 'Siguiente paso'}
            </button>
            <button type="button" className={styles.link} onClick={() => (step === 0 ? setView('coupon') : setStep(step - 1))}>
              {step === 0 ? 'Volver a mi código' : 'Paso anterior'}
            </button>
          </section>
        </div>
      );
    }
    return (
      <div className={styles.shell}>
        {header}
        <section className={styles.pad}>
          <h1 className={styles.couponTitle}>{CAMPAIGN_COPY.couponTitle}</h1>
          <div className={styles.ticket}>
            <span className={styles.ticketLabel}>{`Pro gratis por ${assignment.trialLabel}`}</span>
            <strong className={styles.code}>{assignment.code}</strong>
            <button type="button" className={styles.copy} onClick={copyCode}>{copied ? '¡Copiado!' : 'Copiar código'}</button>
          </div>
          {otherStore && (
            <p className={styles.note}>{`Tu regalo ya quedó asignado para ${name}. Una vez asignado, no se puede cambiar de tienda.`}</p>
          )}
          <div className={styles.couponTerms}>
            <p>{`Después, ${renewalText(assignment)}.`}</p>
            <p>{`Canje hasta el ${shortDeadline(assignment.redeemByUtc)}`}</p>
            {assignment.store === 'android' && <p>Si te cobran hoy, no confirmes.</p>}
          </div>
          <div className={styles.alert} role="alert">{message}</div>
          {isDemo ? (
            <button type="button" className={styles.primary} onClick={() => setMessage('Demo: aquí se abriría la tienda. No se inicia ninguna suscripción.')}>
              {`Canjear en ${name}`}
            </button>
          ) : (
            <a
              className={styles.primary}
              href={redeemUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => {
                trackPromoEvent('promo_redeem_click', { channel: assignment.channel, entry_channel: channel, store: assignment.store });
                // Never hold up navigation or send the coupon URL to analytics.
                fetch('/api/promo/redeem-click', {
                  method: 'POST', credentials: 'same-origin', keepalive: true, referrerPolicy: 'no-referrer',
                }).catch(() => {});
              }}
            >
              {`Canjear en ${name}`}
            </a>
          )}
          <button
            type="button"
            className={styles.link}
            onClick={() => { setStep(0); setView('guide'); if (!isDemo) trackPromoEvent('promo_guide', { channel: assignment.channel, entry_channel: channel, store: assignment.store, step: 1 }); }}
          >
            Cómo canjearlo
          </button>
          <details className={styles.details}>
            <summary>Condiciones del canje</summary>
            <p className={styles.fine}>
              {`Guarda tu código de un solo uso. ${name} puede pedirte un método de pago. Confirma solo si ves ${assignment.trialLabel} gratis. La suscripción se activa al confirmar y se renueva automáticamente. Cancela en ${name} antes del cobro.`}
            </p>
          </details>
        </section>
      </div>
    );
  }

  const copy = CHANNEL_COPY[channel];
  const closedCopy = closed ? CLOSED[closed] : null;
  return (
    <div className={styles.shell}>
      {header}
      <div className={styles.split}>
        <section className={styles.hero}>
          <h1 className={styles.headline}>{CAMPAIGN_COPY.headline}</h1>
          <p className={styles.greeting}>
            {copy.greeting[0]}
            <br />
            {copy.greeting[1]}
          </p>
          <Scene available={Boolean(offer && !closedCopy)} />
        </section>
        {closedCopy ? (
          <section className={styles.pad}>
            <span className={styles.seal}>{closedCopy.seal}</span>
            <h2 className={styles.title}>{closedCopy.title}</h2>
            <p className={styles.lead}>{closedCopy.text}</p>
            {telegramUrl && <a className={styles.action} href={telegramUrl} rel="noopener noreferrer">Ver canal de Telegram</a>}
            <Link prefetch={false} className={styles.link} href="/">Volver a Sismos MX</Link>
            <p className={styles.farewell}>{CAMPAIGN_COPY.farewell}</p>
            <p className={styles.note}>{CAMPAIGN_COPY.farewellSignature}</p>
          </section>
        ) : (
          <section className={styles.pad}>
            <span className={styles.seal}>{copy.seal}</span>
            {offer ? (
              <>
                <h2 className={styles.title}>{`${offer.trialLabel} de Pro gratis`}</h2>
                <p className={styles.lead}>Sin anuncios y con lugares favoritos.</p>
                <div className={styles.terms}>
                  <b>{`Después, ${renewalText(offer)}`}</b>
                  {`Renovación automática. Cancela en ${storeName} antes del primer cobro.`}
                  <p className={styles.deadline}>{`Canje hasta el ${shortDeadline(offer.redeemByUtc)}`}</p>
                </div>
                <p className={styles.eligibility}>
                  {STORE_ELIGIBILITY[store]}
                  <br />
                  La tienda puede pedir un método de pago.
                </p>
                <details className={styles.details}>
                  <summary>Condiciones y privacidad</summary>
                  <p className={styles.fine}>{COMMON_TERMS}</p>
                  <p className={styles.fine}>
                    Usamos Cloudflare Turnstile para verificar tu solicitud y una cookie
                    funcional para mostrarte el mismo código al volver.
                    {' '}
                    <a href="/legal#promo" target="_blank" rel="noopener">Ver aviso completo</a>
                  </p>
                </details>
                <div className={styles.captcha}>
                  {isDemo ? (
                    <label htmlFor="demo-human" className={styles.demoCheck}>
                      <input id="demo-human" type="checkbox" checked={demoChecked} onChange={(event) => setDemoChecked(event.target.checked)} />
                      Soy una persona
                      <small>Simulación</small>
                    </label>
                  ) : <TurnstileBox key={captchaRound} siteKey={siteKey} onToken={setToken} />}
                </div>
                <div className={styles.alert} role="alert">{message}</div>
                <button type="button" className={styles.primary} disabled={busy} onClick={openGift}>
                  {busy ? 'Abriendo tu regalo…' : 'Abrir mi regalo'}
                </button>
                <p className={styles.note}>Ver el código no te suscribe.</p>
                <button
                  type="button"
                  className={styles.link}
                  onClick={() => {
                    if (!isDemo) trackPromoEvent('promo_skip', { channel, store });
                    setView('has_pro');
                  }}
                >
                  Ya tengo Pro o estoy en prueba
                </button>
              </>
            ) : (
              <>
                <h2 className={styles.title}>{`Ya no quedan regalos para ${storeName}`}</h2>
                <p className={styles.lead}>Si usas otra tienda, elígela arriba.</p>
              </>
            )}
            <p className={styles.signature}>{CAMPAIGN_COPY.signature}</p>
          </section>
        )}
      </div>
    </div>
  );
}
