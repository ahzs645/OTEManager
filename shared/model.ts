import {
  studioRecordFields,
  studioTableNames,
  type IssueDesignPlans,
  type IssueStudioObject,
  type IssuePlacements,
  type IssueDesignRevisions,
  type CompositionJobs,
} from "./issue-studio";
// Application IDs stay stable across backup restores; Convex also assigns an internal _id.
export interface Authors {
  sourceAuthorKey?: string | null;
  id: string;
  givenName: string;
  surname: string;
  email: string;
  role:
    | "Staff Writer"
    | "Guest Contributor"
    | "Editor"
    | "Photographer"
    | "Graphic Designer"
    | "Other"
    | null;
  authorType:
    "Student" | "Faculty" | "Staff" | "Organization" | "External" | null;
  studentType: "Undergrad" | "Grad" | "Alumni" | "Other" | null;
  autoDepositAvailable: boolean | null;
  etransferEmail: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface Articles {
  sourceImportKey?: string | null;
  sourceFingerprint?: string | null;
  sourceProvenance?: string | null;
  id: string;
  title: string;
  authorId: string;
  labels?: string[];
  articleTier:
    "Tier 1 (Basic)" | "Tier 2 (Standard)" | "Tier 3 (Advanced)" | null;
  internalStatus:
    | "Draft"
    | "Pending Review"
    | "In Review"
    | "Needs Revision"
    | "Approved"
    | "In Editing"
    | "Ready for Publication"
    | "Published"
    | "Archived"
    | null;
  automationStatus:
    "Processing" | "Pending Review" | "Completed" | "Failed" | null;
  prefersAnonymity: boolean | null;
  articleFilePath: string | null;
  content: string | null;
  feedbackLetter: string | null;
  volume: number | null;
  issue: number | null;
  issueId: string | null;
  paymentStatus: boolean | null;
  paymentAmount: number | null;
  paidAt: Date | null;
  paymentBankReference?: string | null;
  paymentReceipt?: string | null;
  paymentRateSnapshot: string | null;
  paymentCalculatedAt: Date | null;
  paymentIsManual: boolean | null;
  isFeatured: boolean | null;
  hasResearchBonus: boolean | null;
  hasTimeSensitiveBonus: boolean | null;
  hasMultimediaBonus: boolean | null;
  hasProfessionalPhotos: boolean | null;
  hasProfessionalGraphics: boolean | null;
  formResponseId: string | null;
  submittedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ArticleMultimediaTypes {
  id: string;
  articleId: string;
  multimediaType: "Photo" | "Graphic" | "Video" | "Audio" | "Other";
}

export interface ArticleLabels {
  id: string;
  name: string;
}

export interface IssueSectionTemplates {
  id: string;
  name: string;
  fields: { label: string; multiline: boolean; required: boolean }[];
  revision: number;
  definition?: string;
}

export interface Attachments {
  id: string;
  articleId: string;
  attachmentType: "word_document" | "photo" | "graphic" | "other";
  fileName: string;
  originalFileName: string;
  filePath: string;
  fileSize: number | null;
  mimeType: string | null;
  caption: string | null;
  photoNumber: number | null;
  /** Whether a photo goes into issue and WordPress exports. Null on older rows means included. */
  includeInExport: boolean | null;
  /** Marks an image made by someone other than the article author. */
  byAnotherCreator?: boolean;
  createdAt: Date;
}

export interface ArticleNotes {
  id: string;
  articleId: string;
  content: string;
  createdBy: string | null;
  createdAt: Date;
}

export interface StatusHistory {
  id: string;
  articleId: string;
  fromStatus:
    | "Draft"
    | "Pending Review"
    | "In Review"
    | "Needs Revision"
    | "Approved"
    | "In Editing"
    | "Ready for Publication"
    | "Published"
    | "Archived"
    | null;
  toStatus:
    | "Draft"
    | "Pending Review"
    | "In Review"
    | "Needs Revision"
    | "Approved"
    | "In Editing"
    | "Ready for Publication"
    | "Published"
    | "Archived";
  changedBy: string | null;
  changedAt: Date;
  notes: string | null;
}

export interface PaymentRateConfig {
  id: string;
  tier1Rate: number;
  tier2Rate: number;
  tier3Rate: number;
  researchBonus: number;
  multimediaBonus: number;
  timeSensitiveBonus: number;
  professionalPhotoBonus: number;
  professionalGraphicBonus: number;
  updatedAt: Date;
  updatedBy: string | null;
}

export interface PaymentRateHistory {
  id: string;
  ratesSnapshot: string;
  changedBy: string | null;
  changedAt: Date;
  notes: string | null;
}

export interface Volumes {
  id: string;
  volumeNumber: number;
  year: number | null;
  startDate: Date | null;
  endDate: Date | null;
  description: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface Issues {
  sourceProvenance?: string | null;
  id: string;
  volumeId: string;
  issueNumber: number;
  title: string | null;
  releaseDate: Date | null;
  description: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface SavedArticleViews {
  id: string;
  name: string;
  isDefault: boolean | null;
  status: string | null;
  tier: string | null;
  label?: string | null;
  search: string | null;
  sortBy: string | null;
  sortOrder: string | null;
  viewMode: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface SourceArchiveLinks {
  id: string;
  archiveId: string;
  sourceKey: string;
  publicationKey: string;
  articleId: string;
  sourceFingerprint: string;
  createdAt: Date;
  updatedAt: Date;
}
/**
 * Where an article was sent on the web (currently WordPress). One row per
 * article and destination site. Holds only the remote IDs and the outcome of
 * the last send, never credentials.
 */
export interface ArticlePublications {
  id: string;
  articleId: string;
  destination: string;
  siteUrl: string;
  remotePostId: number | null;
  remoteUrl: string | null;
  remoteEditUrl: string | null;
  remoteStatus: string | null;
  contentFingerprint: string | null;
  mediaMap: string | null;
  lastAction: string | null;
  lastResult: string;
  lastError: string | null;
  warnings: string | null;
  lastPushedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}
export const PUBLICATION_RESULTS = ["success", "warning", "failed"] as const;
export interface RowMap {
  sourceArchiveLinks: SourceArchiveLinks;
  issueDesignPlans: IssueDesignPlans;
  issuePages: IssueStudioObject;
  issuePlacements: IssuePlacements;
  issueReservations: IssueStudioObject;
  issueDesignRevisions: IssueDesignRevisions;
  compositionJobs: CompositionJobs;
  authors: Authors;
  articles: Articles;
  articleLabels: ArticleLabels;
  issueSectionTemplates: IssueSectionTemplates;
  articleMultimediaTypes: ArticleMultimediaTypes;
  attachments: Attachments;
  articleNotes: ArticleNotes;
  statusHistory: StatusHistory;
  paymentRateConfig: PaymentRateConfig;
  paymentRateHistory: PaymentRateHistory;
  volumes: Volumes;
  issues: Issues;
  savedArticleViews: SavedArticleViews;
  articlePublications: ArticlePublications;
}
export type TableName = keyof RowMap;
export const tableNames = [
  "sourceArchiveLinks",
  ...studioTableNames,
  "authors",
  "articles",
  "articleLabels",
  "issueSectionTemplates",
  "articleMultimediaTypes",
  "attachments",
  "articleNotes",
  "statusHistory",
  "paymentRateConfig",
  "paymentRateHistory",
  "volumes",
  "issues",
  "savedArticleViews",
  "articlePublications",
] as const;
export const recordDefaults: Record<TableName, Record<string, unknown>> = {
  articlePublications: {
    destination: "wordpress",
    remotePostId: null,
    remoteUrl: null,
    remoteEditUrl: null,
    remoteStatus: null,
    contentFingerprint: null,
    mediaMap: null,
    lastAction: null,
    lastResult: "success",
    lastError: null,
    warnings: null,
    lastPushedAt: null,
    createdAt: "$now",
    updatedAt: "$now",
  },
  sourceArchiveLinks: { createdAt: "$now", updatedAt: "$now" },
  issueDesignPlans: {
    revision: 0,
    pageBudget: 16,
    houseStyle: "ote-2025",
    plannerState: "null",
    createdAt: "$now",
    updatedAt: "$now",
  },
  issuePages: { createdAt: "$now", updatedAt: "$now" },
  issuePlacements: { createdAt: "$now", updatedAt: "$now" },
  issueReservations: { createdAt: "$now", updatedAt: "$now" },
  issueDesignRevisions: { createdAt: "$now" },
  compositionJobs: { status: "queued", createdAt: "$now", updatedAt: "$now" },
  authors: {
    sourceAuthorKey: null,
    role: "Guest Contributor",
    authorType: "Student",
    studentType: null,
    autoDepositAvailable: false,
    etransferEmail: null,
    createdAt: "$now",
    updatedAt: "$now",
  },
  articles: {
    labels: [],
    sourceImportKey: null,
    sourceFingerprint: null,
    sourceProvenance: null,
    articleTier: "Tier 1 (Basic)",
    internalStatus: "Draft",
    automationStatus: "Pending Review",
    prefersAnonymity: false,
    articleFilePath: null,
    content: null,
    feedbackLetter: null,
    volume: null,
    issue: null,
    issueId: null,
    paymentStatus: false,
    paymentAmount: null,
    paidAt: null,
    paymentBankReference: null,
    paymentReceipt: null,
    paymentRateSnapshot: null,
    paymentCalculatedAt: null,
    paymentIsManual: false,
    isFeatured: false,
    hasResearchBonus: false,
    hasTimeSensitiveBonus: false,
    hasMultimediaBonus: null,
    hasProfessionalPhotos: false,
    hasProfessionalGraphics: false,
    formResponseId: null,
    submittedAt: null,
    createdAt: "$now",
    updatedAt: "$now",
  },
  articleMultimediaTypes: {},
  articleLabels: {},
  issueSectionTemplates: {},
  attachments: {
    fileSize: null,
    mimeType: null,
    caption: null,
    photoNumber: null,
    includeInExport: true,
    byAnotherCreator: false,
    createdAt: "$now",
  },
  articleNotes: {
    createdBy: null,
    createdAt: "$now",
  },
  statusHistory: {
    fromStatus: null,
    changedBy: null,
    changedAt: "$now",
    notes: null,
  },
  paymentRateConfig: {
    tier1Rate: 2000,
    tier2Rate: 3500,
    tier3Rate: 5000,
    researchBonus: 1000,
    multimediaBonus: 500,
    timeSensitiveBonus: 500,
    professionalPhotoBonus: 1500,
    professionalGraphicBonus: 1500,
    updatedAt: "$now",
    updatedBy: null,
  },
  paymentRateHistory: {
    changedBy: null,
    changedAt: "$now",
    notes: null,
  },
  volumes: {
    year: null,
    startDate: null,
    endDate: null,
    description: null,
    createdAt: "$now",
    updatedAt: "$now",
  },
  issues: {
    sourceProvenance: null,
    title: null,
    releaseDate: null,
    description: null,
    createdAt: "$now",
    updatedAt: "$now",
  },
  savedArticleViews: {
    isDefault: false,
    status: null,
    tier: null,
    label: null,
    search: null,
    sortBy: null,
    sortOrder: null,
    viewMode: "list",
    createdAt: "$now",
    updatedAt: "$now",
  },
};
export const dateFields: Record<TableName, readonly string[]> = {
  articlePublications: ["lastPushedAt", "createdAt", "updatedAt"],
  sourceArchiveLinks: ["createdAt", "updatedAt"],
  issueDesignPlans: ["createdAt", "updatedAt"],
  issuePages: ["createdAt", "updatedAt"],
  issuePlacements: ["createdAt", "updatedAt"],
  issueReservations: ["createdAt", "updatedAt"],
  issueDesignRevisions: ["createdAt"],
  compositionJobs: ["createdAt", "updatedAt"],
  authors: ["createdAt", "updatedAt"],
  articles: [
    "paidAt",
    "paymentCalculatedAt",
    "submittedAt",
    "createdAt",
    "updatedAt",
  ],
  articleMultimediaTypes: [],
  articleLabels: [],
  issueSectionTemplates: [],
  attachments: ["createdAt"],
  articleNotes: ["createdAt"],
  statusHistory: ["changedAt"],
  paymentRateConfig: ["updatedAt"],
  paymentRateHistory: ["changedAt"],
  volumes: ["startDate", "endDate", "createdAt", "updatedAt"],
  issues: ["releaseDate", "createdAt", "updatedAt"],
  savedArticleViews: ["createdAt", "updatedAt"],
};
export const recordFields = {
  issueSectionTemplates: {
    id: { kind: "uuid", nullable: false, enum: null },
    name: { kind: "text", nullable: false, enum: null },
    fields: { kind: "issueSectionFields", nullable: false, enum: null },
    revision: { kind: "integer", nullable: false, enum: null },
  },
  articlePublications: {
    id: { kind: "uuid", nullable: false, enum: null },
    articleId: { kind: "uuid", nullable: false, enum: null },
    destination: { kind: "text", nullable: false, enum: ["wordpress"] },
    siteUrl: { kind: "text", nullable: false, enum: null },
    remotePostId: { kind: "integer", nullable: true, enum: null },
    remoteUrl: { kind: "text", nullable: true, enum: null },
    remoteEditUrl: { kind: "text", nullable: true, enum: null },
    remoteStatus: { kind: "text", nullable: true, enum: null },
    contentFingerprint: { kind: "text", nullable: true, enum: null },
    mediaMap: { kind: "text", nullable: true, enum: null },
    lastAction: { kind: "text", nullable: true, enum: null },
    lastResult: { kind: "text", nullable: false, enum: PUBLICATION_RESULTS },
    lastError: { kind: "text", nullable: true, enum: null },
    warnings: { kind: "text", nullable: true, enum: null },
    lastPushedAt: { kind: "timestamp", nullable: true, enum: null },
    createdAt: { kind: "timestamp", nullable: false, enum: null },
    updatedAt: { kind: "timestamp", nullable: false, enum: null },
  },
  sourceArchiveLinks: {
    id: { kind: "uuid", nullable: false, enum: null },
    archiveId: { kind: "text", nullable: false, enum: null },
    sourceKey: { kind: "text", nullable: false, enum: null },
    publicationKey: { kind: "text", nullable: false, enum: null },
    articleId: { kind: "uuid", nullable: false, enum: null },
    sourceFingerprint: { kind: "text", nullable: false, enum: null },
    createdAt: { kind: "timestamp", nullable: false, enum: null },
    updatedAt: { kind: "timestamp", nullable: false, enum: null },
  },
  ...studioRecordFields,
  authors: {
    sourceAuthorKey: { kind: "text", nullable: true, enum: null },
    id: {
      kind: "uuid",
      nullable: false,
      enum: null,
    },
    givenName: {
      kind: "text",
      nullable: false,
      enum: null,
    },
    surname: {
      kind: "text",
      nullable: false,
      enum: null,
    },
    email: {
      kind: "text",
      nullable: false,
      enum: null,
    },
    role: {
      kind: "contributorRoleEnum",
      nullable: true,
      enum: [
        "Staff Writer",
        "Guest Contributor",
        "Editor",
        "Photographer",
        "Graphic Designer",
        "Other",
      ],
    },
    authorType: {
      kind: "authorTypeEnum",
      nullable: true,
      enum: ["Student", "Faculty", "Staff", "Organization", "External"],
    },
    studentType: {
      kind: "studentTypeEnum",
      nullable: true,
      enum: ["Undergrad", "Grad", "Alumni", "Other"],
    },
    autoDepositAvailable: {
      kind: "boolean",
      nullable: true,
      enum: null,
    },
    etransferEmail: {
      kind: "text",
      nullable: true,
      enum: null,
    },
    createdAt: {
      kind: "timestamp",
      nullable: false,
      enum: null,
    },
    updatedAt: {
      kind: "timestamp",
      nullable: false,
      enum: null,
    },
  },
  articles: {
    sourceImportKey: { kind: "text", nullable: true, enum: null },
    sourceFingerprint: { kind: "text", nullable: true, enum: null },
    sourceProvenance: { kind: "text", nullable: true, enum: null },
    id: {
      kind: "uuid",
      nullable: false,
      enum: null,
    },
    title: {
      kind: "text",
      nullable: false,
      enum: null,
    },
    authorId: {
      kind: "uuid",
      nullable: false,
      enum: null,
    },
    labels: { kind: "stringArray", nullable: false, enum: null },
    articleTier: {
      kind: "articleTierEnum",
      nullable: true,
      enum: ["Tier 1 (Basic)", "Tier 2 (Standard)", "Tier 3 (Advanced)"],
    },
    internalStatus: {
      kind: "internalStatusEnum",
      nullable: true,
      enum: [
        "Draft",
        "Pending Review",
        "In Review",
        "Needs Revision",
        "Approved",
        "In Editing",
        "Ready for Publication",
        "Published",
        "Archived",
      ],
    },
    automationStatus: {
      kind: "automationStatusEnum",
      nullable: true,
      enum: ["Processing", "Pending Review", "Completed", "Failed"],
    },
    prefersAnonymity: {
      kind: "boolean",
      nullable: true,
      enum: null,
    },
    articleFilePath: {
      kind: "text",
      nullable: true,
      enum: null,
    },
    content: {
      kind: "text",
      nullable: true,
      enum: null,
    },
    feedbackLetter: {
      kind: "text",
      nullable: true,
      enum: null,
    },
    volume: {
      kind: "integer",
      nullable: true,
      enum: null,
    },
    issue: {
      kind: "integer",
      nullable: true,
      enum: null,
    },
    issueId: {
      kind: "uuid",
      nullable: true,
      enum: null,
    },
    paymentStatus: {
      kind: "boolean",
      nullable: true,
      enum: null,
    },
    paymentAmount: {
      kind: "integer",
      nullable: true,
      enum: null,
    },
    paidAt: {
      kind: "timestamp",
      nullable: true,
      enum: null,
    },
    paymentBankReference: { kind: "text", nullable: true, enum: null },
    paymentReceipt: { kind: "text", nullable: true, enum: null },
    paymentRateSnapshot: {
      kind: "text",
      nullable: true,
      enum: null,
    },
    paymentCalculatedAt: {
      kind: "timestamp",
      nullable: true,
      enum: null,
    },
    paymentIsManual: {
      kind: "boolean",
      nullable: true,
      enum: null,
    },
    isFeatured: {
      kind: "boolean",
      nullable: true,
      enum: null,
    },
    hasResearchBonus: {
      kind: "boolean",
      nullable: true,
      enum: null,
    },
    hasTimeSensitiveBonus: {
      kind: "boolean",
      nullable: true,
      enum: null,
    },
    hasMultimediaBonus: {
      kind: "boolean",
      nullable: true,
      enum: null,
    },
    hasProfessionalPhotos: {
      kind: "boolean",
      nullable: true,
      enum: null,
    },
    hasProfessionalGraphics: {
      kind: "boolean",
      nullable: true,
      enum: null,
    },
    formResponseId: {
      kind: "text",
      nullable: true,
      enum: null,
    },
    submittedAt: {
      kind: "timestamp",
      nullable: true,
      enum: null,
    },
    createdAt: {
      kind: "timestamp",
      nullable: false,
      enum: null,
    },
    updatedAt: {
      kind: "timestamp",
      nullable: false,
      enum: null,
    },
  },
  articleLabels: {
    id: { kind: "text", nullable: false, enum: null },
    name: { kind: "text", nullable: false, enum: null },
  },
  articleMultimediaTypes: {
    id: {
      kind: "uuid",
      nullable: false,
      enum: null,
    },
    articleId: {
      kind: "uuid",
      nullable: false,
      enum: null,
    },
    multimediaType: {
      kind: "multimediaTypeEnum",
      nullable: false,
      enum: ["Photo", "Graphic", "Video", "Audio", "Other"],
    },
  },
  attachments: {
    id: {
      kind: "uuid",
      nullable: false,
      enum: null,
    },
    articleId: {
      kind: "uuid",
      nullable: false,
      enum: null,
    },
    attachmentType: {
      kind: "attachmentTypeEnum",
      nullable: false,
      enum: ["word_document", "photo", "graphic", "other"],
    },
    fileName: {
      kind: "text",
      nullable: false,
      enum: null,
    },
    originalFileName: {
      kind: "text",
      nullable: false,
      enum: null,
    },
    filePath: {
      kind: "text",
      nullable: false,
      enum: null,
    },
    fileSize: {
      kind: "integer",
      nullable: true,
      enum: null,
    },
    mimeType: {
      kind: "text",
      nullable: true,
      enum: null,
    },
    caption: {
      kind: "text",
      nullable: true,
      enum: null,
    },
    photoNumber: {
      kind: "integer",
      nullable: true,
      enum: null,
    },
    includeInExport: {
      kind: "boolean",
      nullable: true,
      enum: null,
    },
    byAnotherCreator: {
      kind: "boolean",
      nullable: false,
      enum: null,
    },
    createdAt: {
      kind: "timestamp",
      nullable: false,
      enum: null,
    },
  },
  articleNotes: {
    id: {
      kind: "uuid",
      nullable: false,
      enum: null,
    },
    articleId: {
      kind: "uuid",
      nullable: false,
      enum: null,
    },
    content: {
      kind: "text",
      nullable: false,
      enum: null,
    },
    createdBy: {
      kind: "text",
      nullable: true,
      enum: null,
    },
    createdAt: {
      kind: "timestamp",
      nullable: false,
      enum: null,
    },
  },
  statusHistory: {
    id: {
      kind: "uuid",
      nullable: false,
      enum: null,
    },
    articleId: {
      kind: "uuid",
      nullable: false,
      enum: null,
    },
    fromStatus: {
      kind: "internalStatusEnum",
      nullable: true,
      enum: [
        "Draft",
        "Pending Review",
        "In Review",
        "Needs Revision",
        "Approved",
        "In Editing",
        "Ready for Publication",
        "Published",
        "Archived",
      ],
    },
    toStatus: {
      kind: "internalStatusEnum",
      nullable: false,
      enum: [
        "Draft",
        "Pending Review",
        "In Review",
        "Needs Revision",
        "Approved",
        "In Editing",
        "Ready for Publication",
        "Published",
        "Archived",
      ],
    },
    changedBy: {
      kind: "text",
      nullable: true,
      enum: null,
    },
    changedAt: {
      kind: "timestamp",
      nullable: false,
      enum: null,
    },
    notes: {
      kind: "text",
      nullable: true,
      enum: null,
    },
  },
  paymentRateConfig: {
    id: {
      kind: "uuid",
      nullable: false,
      enum: null,
    },
    tier1Rate: {
      kind: "integer",
      nullable: false,
      enum: null,
    },
    tier2Rate: {
      kind: "integer",
      nullable: false,
      enum: null,
    },
    tier3Rate: {
      kind: "integer",
      nullable: false,
      enum: null,
    },
    researchBonus: {
      kind: "integer",
      nullable: false,
      enum: null,
    },
    multimediaBonus: {
      kind: "integer",
      nullable: false,
      enum: null,
    },
    timeSensitiveBonus: {
      kind: "integer",
      nullable: false,
      enum: null,
    },
    professionalPhotoBonus: {
      kind: "integer",
      nullable: false,
      enum: null,
    },
    professionalGraphicBonus: {
      kind: "integer",
      nullable: false,
      enum: null,
    },
    updatedAt: {
      kind: "timestamp",
      nullable: false,
      enum: null,
    },
    updatedBy: {
      kind: "text",
      nullable: true,
      enum: null,
    },
  },
  paymentRateHistory: {
    id: {
      kind: "uuid",
      nullable: false,
      enum: null,
    },
    ratesSnapshot: {
      kind: "text",
      nullable: false,
      enum: null,
    },
    changedBy: {
      kind: "text",
      nullable: true,
      enum: null,
    },
    changedAt: {
      kind: "timestamp",
      nullable: false,
      enum: null,
    },
    notes: {
      kind: "text",
      nullable: true,
      enum: null,
    },
  },
  volumes: {
    id: {
      kind: "uuid",
      nullable: false,
      enum: null,
    },
    volumeNumber: {
      kind: "integer",
      nullable: false,
      enum: null,
    },
    year: {
      kind: "integer",
      nullable: true,
      enum: null,
    },
    startDate: {
      kind: "timestamp",
      nullable: true,
      enum: null,
    },
    endDate: {
      kind: "timestamp",
      nullable: true,
      enum: null,
    },
    description: {
      kind: "text",
      nullable: true,
      enum: null,
    },
    createdAt: {
      kind: "timestamp",
      nullable: false,
      enum: null,
    },
    updatedAt: {
      kind: "timestamp",
      nullable: false,
      enum: null,
    },
  },
  issues: {
    sourceProvenance: { kind: "text", nullable: true, enum: null },
    id: {
      kind: "uuid",
      nullable: false,
      enum: null,
    },
    volumeId: {
      kind: "uuid",
      nullable: false,
      enum: null,
    },
    issueNumber: {
      kind: "integer",
      nullable: false,
      enum: null,
    },
    title: {
      kind: "text",
      nullable: true,
      enum: null,
    },
    releaseDate: {
      kind: "timestamp",
      nullable: true,
      enum: null,
    },
    description: {
      kind: "text",
      nullable: true,
      enum: null,
    },
    createdAt: {
      kind: "timestamp",
      nullable: false,
      enum: null,
    },
    updatedAt: {
      kind: "timestamp",
      nullable: false,
      enum: null,
    },
  },
  savedArticleViews: {
    id: {
      kind: "uuid",
      nullable: false,
      enum: null,
    },
    name: {
      kind: "text",
      nullable: false,
      enum: null,
    },
    isDefault: {
      kind: "boolean",
      nullable: true,
      enum: null,
    },
    status: {
      kind: "text",
      nullable: true,
      enum: null,
    },
    tier: {
      kind: "text",
      nullable: true,
      enum: null,
    },
    label: { kind: "text", nullable: true, enum: null },
    search: {
      kind: "text",
      nullable: true,
      enum: null,
    },
    sortBy: {
      kind: "text",
      nullable: true,
      enum: null,
    },
    sortOrder: {
      kind: "text",
      nullable: true,
      enum: null,
    },
    viewMode: {
      kind: "text",
      nullable: true,
      enum: null,
    },
    createdAt: {
      kind: "timestamp",
      nullable: false,
      enum: null,
    },
    updatedAt: {
      kind: "timestamp",
      nullable: false,
      enum: null,
    },
  },
} as const;
export type AuthorType = NonNullable<Authors["authorType"]>;
export type StudentType = NonNullable<Authors["studentType"]>;
export const NON_PAID_AUTHOR_TYPES = ["Faculty", "Staff"] as const;
/** Approval remains valid as an article moves through production. */
export const APPROVAL_COMPLETE_STATUSES = [
  "Approved",
  "In Editing",
  "Ready for Publication",
  "Published",
] as const;
export function hasPassedApproval(status: string | null | undefined): boolean {
  return (
    APPROVAL_COMPLETE_STATUSES as readonly (string | null | undefined)[]
  ).includes(status);
}
/** Statuses between "Pending Review" and "Approved"; the "In Progress" filter matches any of them. */
export const IN_PROGRESS_STATUSES = [
  "In Review",
  "Needs Revision",
  "In Editing",
  "Ready for Publication",
] as const;
export const IN_PROGRESS_FILTER = "In Progress";
