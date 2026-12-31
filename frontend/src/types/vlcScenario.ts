export interface VlcScenarioSlot {
  movieId: number;
  uid: string;
  startTimeSeconds: number;
}

export interface VlcScenario {
  id: string;
  name: string;
  description: string;
  tags: string[];
  pinned: boolean;
  slots: VlcScenarioSlot[];
}

export type VlcScenarioSortMode = 'order' | 'name' | 'recent';
