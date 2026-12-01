import { useLocation } from 'react-router';

/** Exposes the router location so tests can assert what is kept in the URL. */
export function LocationProbe() {
  const location = useLocation();
  return <output data-testid="location">{location.pathname + location.search}</output>;
}
