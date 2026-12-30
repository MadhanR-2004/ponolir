/** The couriers offered in the admin. A link is made only where the courier's own page opens one parcel directly;
 *  for the others the admin pastes the link. */
const LINKS: Record<string, ((number: string) => string) | null> = {
  'Blue Dart': (n) => `https://www.bluedart.com/trackdartresultthirdparty?trackFor=0&trackNo=${n}`,
  Delhivery: null,
  DTDC: null,
  Ekart: null,
  'India Post': null,
  Xpressbees: (n) => `https://www.xpressbees.com/shipment/tracking?awbNo=${n}`,
};
export const COURIERS = Object.keys(LINKS);
export const makesLink = (courier: unknown) => typeof courier === 'string' && !!LINKS[courier];

export function linkFor(courier: string | null, number: string | null): string | null {
  const make = courier ? LINKS[courier] : null;
  return make && number ? make(encodeURIComponent(number)) : null;
}
