import type { ArticleRef } from '@news-insight/shared';
import type { SourceInfo } from '../../sources/types';

/** Fictional sources and articles for offline development. All URLs are on example.com. */
export const MOCK_SOURCES: SourceInfo[] = [
  { id: 'mock-wire', name: 'Mock Newswire', enabled: true },
  { id: 'mock-fulltext', name: 'Mock Full-Text API', enabled: true },
  { id: 'mock-feed', name: 'Mock RSS Feed', enabled: true },
];

/** Source that "fails" when the query contains "fail", to exercise the warnings banner. */
export const MOCK_FLAKY_SOURCE_ID = 'mock-feed';

interface Fixture extends Omit<ArticleRef, 'publishedAt'> {
  hoursAgo: number | null;
}

const FIXTURES: Fixture[] = [
  {
    url: 'https://example.com/northwind-herald/city-opens-solar-library',
    title: 'Riverton opens its first solar-powered public library',
    sourceId: 'mock-wire',
    outlet: 'Northwind Herald',
    hoursAgo: 2,
    snippet:
      'The new library runs entirely on rooftop solar panels and was praised by residents as a success for the city climate plan. Officials expect energy savings to boost the culture budget.',
  },
  {
    url: 'https://example.com/fulltext/contoso-ai-chip-results',
    title: 'Contoso posts record AI chip revenue but announces layoffs',
    sourceId: 'mock-fulltext',
    outlet: 'The Example Ledger',
    hoursAgo: 5,
    snippet:
      'Contoso reported record quarterly growth in its AI chip division while cutting 800 jobs.',
    fullText:
      'Contoso Semiconductors reported record quarterly revenue on Tuesday, driven by strong growth in demand for its AI accelerator chips. ' +
      'Revenue rose 34 percent compared with the same quarter last year, beating analyst expectations. ' +
      'At the same time, the company announced layoffs affecting roughly 800 employees in its legacy storage business. ' +
      'Chief executive Dana Whitfield said the cuts were part of a shift toward data-centre products. ' +
      'Unions expressed concern about the timing of the layoffs given the strong results. ' +
      'Shares rose 6 percent in after-hours trading.',
  },
  {
    url: 'https://example.com/harbor-gazette/storm-damages-port',
    title: 'Storm damages Port Ellis, delaying shipments for days',
    sourceId: 'mock-wire',
    outlet: 'Harbor Gazette',
    hoursAgo: 9,
    snippet:
      'High winds caused heavy damage to cranes at Port Ellis. Operators warn of a backlog and losses for local exporters as repairs continue.',
  },
  {
    url: 'https://example.com/paywall/fabrikam-weekly/central-bank-rates',
    title: 'Central bank holds interest rates steady, signals patience',
    sourceId: 'mock-feed',
    outlet: 'Fabrikam Weekly',
    hoursAgo: 20,
    snippet:
      'The central bank left its benchmark rate unchanged at 3.5 percent and said it would review the data at its next meeting.',
  },
  {
    url: 'https://example.com/tech-review/open-source-ai-model?utm_source=rss',
    title: 'Volunteers release open-source AI model for rare languages',
    sourceId: 'mock-feed',
    outlet: 'Example Tech Review',
    hoursAgo: 30,
    snippet:
      'A volunteer group released an open-source language model covering 40 rare languages, a breakthrough that linguists say could improve access to education.',
  },
  {
    url: 'https://example.com/longread/northwind-herald/climate-farming',
    title: 'Long read: how drought is reshaping farming in the valley',
    sourceId: 'mock-wire',
    outlet: 'Northwind Herald',
    hoursAgo: 52,
    snippet:
      'Farmers face a third year of drought. Some report crop losses, while others see gains from new irrigation techniques and drought-resistant seeds.',
  },
  {
    url: 'https://example.com/civic-times/council-schedules-transit-vote',
    title: 'City council schedules vote on new transit routes',
    sourceId: 'mock-wire',
    outlet: 'Civic Times',
    hoursAgo: 75,
    snippet:
      'The council will vote next month on a proposal to add three bus routes. Public comment is open until the end of the week.',
  },
  {
    url: 'https://example.com/tech-review/data-breach-retailer',
    title: 'Retailer confirms data breach affecting loyalty members',
    sourceId: 'mock-feed',
    outlet: 'Example Tech Review',
    hoursAgo: 100,
    snippet:
      'The retailer said attackers accessed names and emails of loyalty program members. Regulators have opened an inquiry amid growing concern.',
  },
  {
    url: 'https://example.com/sports-daily/underdogs-win-final',
    title: 'Underdogs win the regional football final in extra time',
    sourceId: 'mock-wire',
    outlet: 'Sports Daily Example',
    hoursAgo: 200,
    snippet: null,
  },
  {
    url: 'https://example.com/northwind-herald/market-recovery',
    title: 'Markets extend recovery as inflation cools',
    sourceId: 'mock-wire',
    outlet: 'Northwind Herald',
    hoursAgo: 400,
    snippet:
      'Stock markets posted gains for a fourth straight week as inflation data came in lower than expected, fuelling hopes of a soft landing.',
  },
];

/**
 * More fixtures so the latest feed spans several pages: [hoursAgo, sourceId, outlet, slug, title,
 * snippet]. Roughly two thirds fall within the last 7 days. `mock-fulltext` items get a full text.
 */
const MORE: [number, string, string, string, string, string][] = [
  [
    1,
    'mock-wire',
    'Civic Times',
    'civic-times/bridge-reopens',
    'Riverside bridge reopens after two-year renovation',
    'The bridge reopened to traffic on Monday, ahead of schedule. Commuters praised the new cycle lanes.',
  ],
  [
    3,
    'mock-fulltext',
    'The Example Ledger',
    'fulltext/fabrikam-merger-talks',
    'Fabrikam and Tailspin confirm early merger talks',
    'The two logistics firms said discussions were at an early stage and no deal was guaranteed.',
  ],
  [
    4,
    'mock-feed',
    'Example Tech Review',
    'tech-review/browser-privacy-update',
    'Major browser update blocks third-party cookies by default',
    'The update limits cross-site tracking. Advertisers warn of revenue losses while privacy groups welcome the change.',
  ],
  [
    7,
    'mock-wire',
    'Harbor Gazette',
    'harbor-gazette/ferry-strike-ends',
    'Ferry workers end strike after pay deal',
    'Services resume on Thursday after unions accepted a two-year pay agreement, ending a week of delays.',
  ],
  [
    12,
    'mock-fulltext',
    'The Example Ledger',
    'fulltext/retail-sales-holiday',
    'Holiday retail sales beat forecasts as shoppers return',
    'Retail sales rose 4 percent year on year, with strong growth in online orders and electronics.',
  ],
  [
    14,
    'mock-wire',
    'Northwind Herald',
    'northwind-herald/hospital-wait-times',
    'Hospital wait times fall for third month in a row',
    'Health officials credit extra weekend clinics for the improvement, though staff shortages remain a concern.',
  ],
  [
    17,
    'mock-feed',
    'Fabrikam Weekly',
    'fabrikam-weekly/housing-starts',
    'Housing starts slow as mortgage costs bite',
    'Builders broke ground on fewer homes last month, a decline analysts link to higher borrowing costs.',
  ],
  [
    23,
    'mock-wire',
    'Sports Daily Example',
    'sports-daily/marathon-record',
    'Course record falls at the city marathon',
    'The winner finished in 2:04:11, beating the previous course record by 40 seconds in cool conditions.',
  ],
  [
    27,
    'mock-fulltext',
    'Global Example Post',
    'fulltext/global-post/climate-summit-deal',
    'Climate summit ends with a modest deal on methane',
    'Delegates agreed to cut methane emissions, though campaigners said the targets were too weak.',
  ],
  [
    36,
    'mock-feed',
    'Example Tech Review',
    'tech-review/quantum-startup-funding',
    'Quantum computing startup raises new funding round',
    'The company plans to double its research staff and expects its next chip to improve error rates.',
  ],
  [
    41,
    'mock-wire',
    'Civic Times',
    'civic-times/library-hours-extended',
    'Public libraries extend evening hours this winter',
    'The council approved funding to keep branches open until 9pm, a boost for students during exams.',
  ],
  [
    47,
    'mock-wire',
    'Harbor Gazette',
    'harbor-gazette/fishing-quotas',
    'Fishing quotas cut again amid stock concerns',
    'Regulators announced cuts to cod quotas. Fishing crews warn the decision could cost jobs along the coast.',
  ],
  [
    60,
    'mock-fulltext',
    'The Example Ledger',
    'fulltext/airline-fuel-costs',
    'Airline warns fuel costs will squeeze profits',
    'The carrier cut its full-year outlook and said ticket prices could rise as fuel costs climb.',
  ],
  [
    68,
    'mock-feed',
    'Fabrikam Weekly',
    'paywall/fabrikam-weekly/pension-reform',
    'Pension reform plan draws mixed reactions',
    'The proposal would raise contributions gradually. Unions object while business groups say it is overdue.',
  ],
  [
    84,
    'mock-wire',
    'Northwind Herald',
    'northwind-herald/school-meals',
    'Free school meals expanded to all primary pupils',
    'Parents and teachers praised the plan, which officials expect to improve attendance and concentration.',
  ],
  [
    110,
    'mock-feed',
    'Example Tech Review',
    'tech-review/smartphone-repair-law',
    'Right-to-repair law requires spare parts for seven years',
    'Manufacturers must supply parts and manuals, a win for repair shops and consumers.',
  ],
  [
    130,
    'mock-wire',
    'Sports Daily Example',
    'sports-daily/stadium-plan-approved',
    'New stadium plan approved despite traffic worries',
    'The 40,000-seat stadium will open in 2029. Residents raised concern about parking and congestion.',
  ],
  [
    150,
    'mock-fulltext',
    'Global Example Post',
    'fulltext/global-post/water-shortage',
    'Reservoir levels drop as dry spell continues',
    'Water companies urged customers to save water after the driest autumn in two decades.',
  ],
  [
    180,
    'mock-wire',
    'Civic Times',
    'civic-times/tram-extension',
    'Tram line extension opens to the airport',
    'The new stretch cuts journey times to 25 minutes and is expected to boost tourism.',
  ],
  [
    220,
    'mock-feed',
    'Example Tech Review',
    'tech-review/cloud-outage',
    'Cloud outage takes down popular apps for hours',
    'A configuration error caused a regional outage. The provider apologised and promised a full review.',
  ],
  [
    250,
    'mock-fulltext',
    'The Example Ledger',
    'fulltext/central-bank-minutes',
    'Central bank minutes show split over next move',
    'Policymakers were divided on whether inflation had cooled enough to consider cutting rates.',
  ],
  [
    280,
    'mock-wire',
    'Harbor Gazette',
    'harbor-gazette/wind-farm-approved',
    'Offshore wind farm gets the green light',
    'The project will power 600,000 homes. Developers expect construction to create 2,000 jobs.',
  ],
  [
    310,
    'mock-wire',
    'Northwind Herald',
    'northwind-herald/museum-reopens',
    'City museum reopens with a new dinosaur hall',
    'Visitor numbers hit a record on opening weekend as families queued around the block.',
  ],
  [
    340,
    'mock-feed',
    'Fabrikam Weekly',
    'fabrikam-weekly/small-business-loans',
    'Small businesses report tighter access to loans',
    'A survey found one in three firms had a loan application declined, up from one in five last year.',
  ],
  [
    370,
    'mock-fulltext',
    'Global Example Post',
    'fulltext/global-post/vaccine-trial',
    'Malaria vaccine trial shows promising results',
    'Researchers reported a 70 percent reduction in cases among children, calling it a breakthrough.',
  ],
  [
    430,
    'mock-wire',
    'Sports Daily Example',
    'sports-daily/coach-resigns',
    'National team coach resigns after cup exit',
    'The coach stepped down a day after the team lost in the group stage, citing the need for change.',
  ],
  [
    470,
    'mock-feed',
    'Example Tech Review',
    'tech-review/ev-battery-plant',
    'Electric vehicle battery plant to open next year',
    'The factory will produce batteries for 300,000 cars a year and create 1,500 jobs.',
  ],
  [
    510,
    'mock-wire',
    'Civic Times',
    'civic-times/noise-complaints',
    'Night-time noise complaints rise in the old town',
    'Residents want earlier closing times for bars. Owners warn that cuts to opening hours would hurt business.',
  ],
  [
    550,
    'mock-fulltext',
    'The Example Ledger',
    'fulltext/coffee-prices',
    'Coffee prices hit a ten-year high',
    'Poor harvests in key growing regions pushed prices up, and roasters warn shoppers will pay more.',
  ],
  [
    590,
    'mock-wire',
    'Harbor Gazette',
    'harbor-gazette/lighthouse-restored',
    'Historic lighthouse restored by volunteers',
    'The 150-year-old lighthouse is lit again after a three-year restoration funded by donations.',
  ],
  [
    630,
    'mock-feed',
    'Fabrikam Weekly',
    'fabrikam-weekly/office-vacancies',
    'Office vacancies climb as hybrid work sticks',
    'Vacancy rates reached 18 percent, and landlords are converting older buildings into flats.',
  ],
  [
    670,
    'mock-wire',
    'Northwind Herald',
    'northwind-herald/flood-defences',
    'Flood defences completed ahead of winter storms',
    'The new barriers protect 4,000 homes. Engineers say they would have prevented last year’s damage.',
  ],
  [
    700,
    'mock-fulltext',
    'Global Example Post',
    'fulltext/global-post/space-telescope',
    'Space telescope captures the most distant galaxy yet',
    'Astronomers say the galaxy formed just 300 million years after the Big Bang.',
  ],
  [
    715,
    'mock-wire',
    'Sports Daily Example',
    'sports-daily/chess-prodigy',
    'Twelve-year-old becomes the youngest chess grandmaster',
    'The prodigy secured the title with a win in the final round, breaking a record that stood for 20 years.',
  ],
];

const fullTextFor = (title: string, snippet: string) =>
  `${title}. ${snippet} ` +
  'The report includes comments from officials, analysts and people directly affected. ' +
  'Further details are expected to be published in the coming days. ' +
  'This is fixture text from the mock full-text source.';

const ALL_FIXTURES: Fixture[] = [
  ...FIXTURES,
  ...MORE.map(([hoursAgo, sourceId, outlet, slug, title, snippet]): Fixture => ({
    url: `https://example.com/${slug}`,
    title,
    sourceId,
    outlet,
    hoursAgo,
    snippet,
    ...(sourceId === 'mock-fulltext' && { fullText: fullTextFor(title, snippet) }),
  })),
];

/** Fixture articles with `publishedAt` relative to `now`, so they always look recent. */
export function buildMockArticles(now: Date): ArticleRef[] {
  return ALL_FIXTURES.map(({ hoursAgo, ...article }) => ({
    ...article,
    publishedAt:
      hoursAgo === null ? null : new Date(now.getTime() - hoursAgo * 3_600_000).toISOString(),
  }));
}
