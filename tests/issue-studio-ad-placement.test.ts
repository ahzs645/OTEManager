import { expect, test } from "vitest";
import { moveIssueAd, suggestAdPages } from "../shared/issue-studio-ad-placement";
import type { IssueStudioState } from "../shared/issue-studio";

test("moves one ad to a compatible page and keeps the story's frame identity", () => {
  const ad = { id:"half", pageNumber:15, rect:[378,100,342,644], kind:"booked-ad", artworkStatus:"pending" } as const;
  const page = (number: number, slots: object[], locked = false) => ({
    id: "page-"+number, pageNumber:number, mode:"replace", locked,
    template:{id:"recipe-"+number,kind:"story",slots},
  });
  const source=page(15,[{id:"studio-reservation-half",role:"ad",rect:[378,100,720,744]}]);
  const target=page(7,[
    {id:"continued",role:"text",rect:[50,76,375,101]},
    {id:"body",role:"body",rect:[50,104,707,740],columns:3},
  ]);
  const occupied=page(8,[{id:"picture",role:"photo",rect:[400,140,600,310]}]);
  const locked=page(9,[],true);
  const state: IssueStudioState={
    pageBudget:16,houseStyle:"ote-2025",pages:[source,target,occupied,locked],placements:[],
    reservations:[{...ad,rect:[...ad.rect]}],plannerState:{savedPages:[source,target,occupied,locked]},
  };
  expect(suggestAdPages(state,state.reservations[0]).map(choice=>choice.pageNumber)).toEqual([7]);
  const moved=moveIssueAd(state,"half",7);
  expect(moved?.reservations[0].pageNumber).toBe(7);
  expect(state.reservations[0].pageNumber).toBe(15);
  expect((moved?.plannerState?.savedPages as Array<typeof target>)[1].template.slots)
    .toContainEqual({id:"body",role:"body",rect:[50,104,370,740],columns:2});
  expect((moved?.plannerState?.savedPages as Array<typeof target>)[0].template.slots).toEqual([]);
});
