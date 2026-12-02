// Re-export all mutations from domain-specific files

// Connection/Configuration mutations
export { getConnectionConfig } from "./connectionMutations";

// Payment mutations
export {
  updatePaymentRateConfig,
  calculateArticlePayment,
  setManualPayment,
  markPaymentComplete,
  updateArticleBonusFlags,
} from "./paymentMutations";

// Article mutations
export {
  createArticle,
  updateArticleStatus,
  updateArticle,
  updateArticleContent,
  setArticleLabel,
  updateArticleFeedbackLetter,
  updateArticleTier,
  toggleArticleFeatured,
  deleteArticle,
  updateAttachmentCaption,
  setAttachmentByAnotherCreator,
  setAttachmentsIncludeInExport,
  deleteAttachment,
  updateArticleIssue,
} from "./articleMutations";

// Note mutations
export {
  addArticleNote,
  updateArticleNote,
  deleteArticleNote,
} from "./noteMutations";

// Volume/Issue mutations
export {
  createVolume,
  updateVolume,
  deleteVolume,
  createIssue,
  updateIssue,
  deleteIssue,
  migrateLegacyVolumeIssues,
} from "./volumeIssueMutations";

// Author mutations
export { updateAuthorPaymentInfo } from "./authorMutations";

// Saved view mutations
export {
  getSavedViews,
  getDefaultView,
  createSavedView,
  updateSavedView,
  setDefaultView,
  clearDefaultView,
  deleteSavedView,
  type SavedViewConfig,
  type SavedView,
} from "./savedViewMutations";

// WordPress publishing
export {
  getWordPressConnection,
  sendArticlesToWordPress,
  sendIssueToWordPress,
} from "./wordpressMutations";
