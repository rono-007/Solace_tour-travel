import { preload } from 'react-dom';
import TravelSite from './travel-site';

export default function HomePage() {
  preload('/assets/alpine-lake.webp', { as: 'image' });
  return <TravelSite agencyNumber={process.env.WHATSAPP_NUMBER || ''} />;
}
