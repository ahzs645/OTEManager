import type { Issues, Volumes } from "./model";

type Issue = Pick<Issues, "id" | "issueNumber" | "title" | "releaseDate" | "createdAt">;
export type VolumeWithIssues = Pick<Volumes, "id" | "volumeNumber" | "year"> & {
  issues: Issue[];
};

type Assignment = { volume: VolumeWithIssues; issue: Issue };

const compareSeries = (a: Assignment, b: Assignment) =>
  a.volume.volumeNumber - b.volume.volumeNumber ||
  a.issue.issueNumber - b.issue.issueNumber ||
  a.issue.id.localeCompare(b.issue.id);

export function publicationShortcuts(volumes: VolumeWithIssues[]) {
  let latest: Assignment | undefined;
  let newest: Assignment | undefined;
  for (const volume of volumes) {
    for (const issue of volume.issues) {
      const assignment = { volume, issue };
      if (!latest || compareSeries(assignment, latest) > 0) latest = assignment;
      if (!newest || (+issue.createdAt - +newest.issue.createdAt ||
          compareSeries(assignment, newest)) > 0) newest = assignment;
    }
  }
  return { latest, newest };
}
