export type ActivityStatus = "DRAFT" | "ACTIVE" | "COMPLETED";
export type MatchMode = "SINGLES" | "DOUBLES";
export type MemberRole = "OWNER" | "PARTICIPANT";
export type MatchStatus = "PENDING" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";

export type Member = {
  id: string;
  deviceId: string;
  nickname: string;
  role: MemberRole;
  joinedAt: string;
};

export type Team = {
  id: string;
  name: string;
  memberIds: string[];
  sortOrder: number;
};

export type Game = {
  number: number;
  teamAScore: number;
  teamBScore: number;
  winnerTeamId: string | null;
  status: "PENDING" | "IN_PROGRESS" | "COMPLETED";
};

export type ScoreEvent = {
  sideId: string;
  operatorId: string;
  serverId?: string;
  openingReceiverId?: string;
  gameNumber: number;
  createdAt: string;
};

export type Match = {
  id: string;
  playerAId: string;
  playerBId: string;
  playerAIds: string[];
  playerBIds: string[];
  plannedGames: 1 | 2 | 3 | 4 | 5;
  status: MatchStatus;
  order: number;
  round?: number;
  courtNumber?: number;
  games: Game[];
  scoreEvents: ScoreEvent[];
  winnerTeamId: string | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
};

export type Activity = {
  id: string;
  name: string;
  eventDate: string;
  status: ActivityStatus;
  ownerId: string;
  refereeIds?: string[];
  inviteCode: string;
  defaultGames: 1 | 2 | 3 | 4 | 5;
  totalMatchCount: number;
  appearancesPerPerson?: number;
  courtCount?: number;
  matchMode: MatchMode;
  members: Member[];
  teams: Team[];
  matches: Match[];
  createdAt: string;
  updatedAt: string;
  finishedAt: string | null;
  finishReason: string | null;
};
