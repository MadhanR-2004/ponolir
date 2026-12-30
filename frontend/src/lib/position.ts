export const NOT_FOUND = 'We could not find your location. Please type your pincode';
const FAR_OFF = 5000; // metres. A computer without GPS is sometimes placed in another city

/** Asks the browser where the customer is, to about 100 metres. Fails with a message that can be shown. */
export function whereAmI(): Promise<{ latitude: number; longitude: number }> {
  return new Promise((found, refuse) => {
    if (!navigator.geolocation) return refuse(new Error(NOT_FOUND)); // also on an address without https
    navigator.geolocation.getCurrentPosition(
      ({ coords: { latitude, longitude, accuracy } }) => {
        if (accuracy > FAR_OFF) return refuse(new Error('Your location is not exact enough. Please type your pincode'));
        found({ latitude: Number(latitude.toFixed(3)), longitude: Number(longitude.toFixed(3)) });
      },
      (e) => refuse(new Error(e.code === 1 ? 'Your browser did not share your location. Please type your pincode' : NOT_FOUND)),
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 },
    );
  });
}
