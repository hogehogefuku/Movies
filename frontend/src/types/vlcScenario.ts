export interface VlcScenarioSlot {
  movieId: number;
  uid: string;
  startTimeSeconds: number;
}

export interface VlcScenario {
  id: string;
  name: string;
  description: string;
  slots: VlcScenarioSlot[];
}
