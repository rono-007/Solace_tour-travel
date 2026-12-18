export interface CoverImageDto {
  url: string;
  alt: string;
  width?: number;
  height?: number;
  focalX?: number;
  focalY?: number;
}

export interface ItineraryEntry {
  day: number;
  title: string;
  description: string;
}

export interface TravellerRules {
  adultsMin: number;
  childrenAllowed: boolean;
  infantsAllowed: boolean;
  countChildrenTowardOccupancy: boolean;
  countInfantsTowardOccupancy: boolean;
  childMaxAge?: number;
  infantMaxAge?: number;
}

export interface GalleryEntry {
  mediaId: string;
  alt: string;
  focalX: number;
  focalY: number;
}
