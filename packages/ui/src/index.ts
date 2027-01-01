export type { SpookyConfigValues, SpookyConfigGlobal, SpookyTokenClaims, SpookyRole, SpookyAuthGlobal } from './types/spooky-globals';
export { ConfigProvider, useConfig } from './providers/ConfigProvider';
export {
  authCookieSettings,
  buildClearAuthCookie,
  DEFAULT_AUTH_COOKIE_NAME,
  DEFAULT_AUTH_COOKIE_DOMAIN,
} from './lib/authCookie';
export type { AuthCookieSettings } from './lib/authCookie';
export { getLoadedEnv } from './lib/environment';
export { useAuth } from './hooks/useAuth';
export type { UseAuth } from './hooks/useAuth';
export { useToast } from './hooks/useToast';
export type { ToastApi } from './hooks/useToast';
export { usePhotoUpload } from './hooks/usePhotoUpload';
export type { UsePhotoUpload, PhotoUploadOptions, UploadedPhoto } from './hooks/usePhotoUpload';
export { useImageEditor } from './hooks/useImageEditor';
export type { UseImageEditor } from './hooks/useImageEditor';
export { useFilePicker } from './hooks/useFilePicker';
export type { UseFilePicker } from './hooks/useFilePicker';
export { ImageEditorModal } from './components/ImageEditorModal';
export type { ImageEditorModalProps } from './components/ImageEditorModal';
export { LibraryImageEditor } from './components/LibraryImageEditor';
export type { LibraryImageEditorProps } from './components/LibraryImageEditor';
export { FileDropModal } from './components/FileDropModal';
export type { FileDropModalProps } from './components/FileDropModal';
export { getEditedImage, createImage } from './lib/imageCanvas';
export type { ImageSource, ImageTransforms, CropPixels } from './lib/imageCanvas';
export { useReceiptExtractor } from './hooks/useReceiptExtractor';
export type {
  UseReceiptExtractor,
  ReceiptExtractorConfig,
  ReceiptExtractorCostConfig,
  ReceiptExtractorCaches,
  ReceiptExtractorContextData,
  ReceiptExtractorRelatedConfig,
  ReceiptExtractorConfirmedItem,
  ReceiptExtractorOption,
  ReceiptExtractorPhase,
  ReceiptReviewItem,
} from './hooks/useReceiptExtractor';
export { ReceiptExtractorModal } from './components/ReceiptExtractorModal';
export type { ReceiptExtractorModalProps } from './components/ReceiptExtractorModal';
export { rasterizePdfToImage } from './lib/rasterizePdf';
export type { RasterizePdfOptions } from './lib/rasterizePdf';
export { normalizeUploadFiles, isHeicFile, isPdfFile } from './lib/normalizeUpload';
export { ThemeProvider, useTheme } from './providers/ThemeProvider';
export type { Theme } from './providers/ThemeProvider';
export { ThemeSwitch } from './components/ThemeSwitch';
export { Typography } from './components/Typography';
export type { TypographyType } from './components/Typography';
export { Breadcrumbs, PageContainer, PageHeader, LoadingState, ErrorState, EmptyState } from './components/Layout';
export type { Crumb } from './components/Layout';
export { AppHeader } from './components/AppHeader';
export type { AppHeaderProps } from './components/AppHeader';
export { AuthGate } from './components/AuthGate';
export {
  StatusChip,
  SeasonChip,
  seasonChipColor,
  stateChipColor,
  priorityChipColor,
  effortChipColor,
  roleChipColor,
} from './components/chips';
export type { ChipColor } from './components/chips';
export { ConfirmDialog } from './components/ConfirmDialog';
export type { ConfirmDialogProps, ConfirmColor } from './components/ConfirmDialog';
export { useConfirm } from './hooks/useConfirm';
export type { UseConfirm, ConfirmOptions } from './hooks/useConfirm';
export { useResumablePoll } from './hooks/useResumablePoll';
export type { UseResumablePoll, ResumablePollConfig } from './hooks/useResumablePoll';
export { FilterBar } from './components/FilterBar';
export type { FilterBarProps, Filters, FilterOption } from './components/FilterBar';
export { EntityPicker } from './components/EntityPicker';
export type { EntityPickerProps, PickerOption } from './components/EntityPicker';
export { EntityList } from './components/EntityList';
export type { EntityListProps, EntityListOption } from './components/EntityList';
export { PhotoGallery } from './components/PhotoGallery';
export type { PhotoGalleryProps, PhotoGalleryContext, PhotoGalleryPhoto } from './components/PhotoGallery';
export { SpookyImage } from './components/SpookyImage';
export type { SpookyImageProps } from './components/SpookyImage';
export { photoUrls } from './lib/photoUrls';
export type { PhotoUrls, PhotoUrlSource, PhotoTier } from './lib/photoUrls';
export { PhotoLightbox } from './components/PhotoLightbox';
export type { PhotoLightboxProps, LightboxPhoto, LightboxThumbnailProps } from './components/PhotoLightbox';
export { DemoResetBanner, isDemoEnv } from './components/DemoResetBanner';
export { LogoMark, Wordmark } from './components/LogoMark';
export type { LogoMarkProps } from './components/LogoMark';
export { StatRow } from './components/StatRow';
export type { StatRowProps, StatItem, StatTone } from './components/StatRow';
export { HeroBanner } from './components/HeroBanner';
export type { HeroBannerProps } from './components/HeroBanner';
export { ActionRow } from './components/ActionRow';
export type { ActionRowProps } from './components/ActionRow';
export { ToolTile } from './components/ToolTile';
export type { ToolTileProps } from './components/ToolTile';
export { SubTile } from './components/SubTile';
export type { SubTileProps } from './components/SubTile';
export { SectionCard } from './components/SectionCard';
export type { SectionCardProps, SectionRow } from './components/SectionCard';
export { SectionNav } from './components/SectionNav';
export type { SectionNavItem } from './components/SectionNav';
export { WhereLine } from './components/WhereLine';
export type { WhereLineProps, WhereTone } from './components/WhereLine';
export { useActiveDeployments, ACTIVE_DEPLOYMENT_STATUSES } from './hooks/useActiveDeployments';
export type { UseActiveDeployments } from './hooks/useActiveDeployments';
export { DeploymentIntakePrompt } from './components/DeploymentIntakePrompt';
export type {
  DeploymentIntakePromptProps,
  DeploymentIntakeItem,
  DeploymentIntakeResult,
  DeploymentIntakeStatus,
} from './components/DeploymentIntakePrompt';
export {
  filterActiveDeployments,
  interpretStageResponse,
  deploymentsStagingUrl,
  resolveDeploymentsOrigin,
} from './lib/deploymentIntake';
export type { IntakeDeployment, StageFailure, StageOutcome, StageResponseData } from './lib/deploymentIntake';
export { spookyHeroUI } from './theme';
export { Stepper } from './components/Stepper';
export type { StepperProps } from './components/Stepper';
