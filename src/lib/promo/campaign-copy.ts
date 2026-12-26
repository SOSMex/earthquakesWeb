import type { PromoChannel } from './contract';

// Everything that belongs to the season lives here. To run the same promotion
// after Christmas, change these lines and nothing else.
export const CAMPAIGN_COPY = {
  headline: '¡Feliz Navidad!',
  offerLead: 'Nuestro regalo para ti esta Navidad.',
  signature: 'Con cariño, el equipo de Sismos MX',
  openingTitle: 'Un regalo para ti',
  openingGreeting: 'Gracias por confiar en Sismos MX.',
  couponTitle: '¡Este regalo es para ti!',
  farewell: 'Que pases unas fiestas llenas de paz.',
  farewellSignature: 'El equipo de Sismos MX',
};

// Eligibility wording approved for the pilot.
// Durations and prices are not written here: they come from the API offer.
export const STORE_ELIGIBILITY = {
  android: 'Si ya tienes Pro o una prueba activa, deja este regalo para alguien más.',
  ios: 'Solo para quienes nunca han tenido una suscripción ni una prueba de Pro en la App Store.',
} as const;

export const COMMON_TERMS = 'Oferta para México. La tienda confirma si puedes canjearla y puede pedirte un método de pago. '
  + 'Revisa el precio y la fecha de cobro antes de aceptar. Tus avisos sísmicos siguen funcionando sin Pro.';

const COMMUNITY = {
  greeting: ['Gracias por confiar en Sismos MX', 'y dejarnos acompañarte este año.'],
  seal: 'De parte de Sismos MX',
};

export const CHANNEL_COPY: Record<PromoChannel, { greeting: string[]; seal: string }> = {
  direct: COMMUNITY,
  telegram: COMMUNITY,
  alertsismicomx: COMMUNITY,
  push: {
    greeting: ['Gracias por volver a Sismos MX tan seguido.', 'Este regalo es para ti.'],
    seal: 'Gracias por tu fidelidad',
  },
};
