import { picture, type Msg } from "../model";

export const tracks = [
  { title: "Saltwater", src: "/saltwater.mp3", cover: picture("waves") },
  { title: "Sunday", src: "/sunday.mp3", cover: picture("sun") },
];

export function lastTrack(messages: Msg[]) {
  const last = messages.findLast((message) => message.type === "song");
  return tracks.find((track) => track.title === last?.text) ?? tracks[0];
}
