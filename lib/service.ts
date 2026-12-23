import type { Match } from "./domain";

export function serviceForNextRally(match: Match, chosenServer = "", chosenReceiver = "") {
  const sides = [match.playerAIds ?? [match.playerAId], match.playerBIds ?? [match.playerBId]];
  const completed = match.games.filter(game => game.status === "COMPLETED");
  const gameNumber = Math.min(completed.length + 1, match.plannedGames);
  const previousGames = completed.filter(game => game.number < gameNumber);
  // Old recordings can have incorrect event.gameNumber values. The actual
  // finished scores still tell us exactly where this game's rallies begin.
  const offset = previousGames.reduce((sum, game) => sum + game.teamAScore + game.teamBScore, 0);
  const events = match.scoreEvents.slice(offset);
  const previousWinner = previousGames.at(-1)?.winnerTeamId;
  const serverOptions = previousWinner ? sides.find(side => side[0] === previousWinner)! : sides.flat();
  const candidate = events[0]?.serverId ?? chosenServer;
  const opener = serverOptions.includes(candidate) ? candidate : serverOptions[0];
  const serving = sides.find(side => side.includes(opener))!;
  const receiving = serving === sides[0] ? sides[1] : sides[0];
  const receiverCandidate = events.length ? events[0].openingReceiverId ?? receiving[0] : chosenReceiver;
  const receiver = receiving.includes(receiverCandidate) ? receiverCandidate : receiving[0];
  const cycle = serving.length === 2
    ? [opener, receiving.find(id => id !== receiver)!, serving.find(id => id !== opener)!, receiver]
    : [opener, receiver];
  let turn = 0;
  for (const event of events) {
    const currentSide = turn % 2 === 0 ? serving : receiving;
    if (event.sideId !== currentSide[0]) turn = (turn + 1) % cycle.length;
  }
  return { gameNumber, serverId: cycle[turn], receiver, serverOptions, receiving, opening: events.length === 0 };
}
