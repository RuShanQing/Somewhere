import type { components } from './generated';

/** 注册/登录响应：不包含 email。 */
export type AuthSessionUser = components['schemas']['AuthSessionUserDto'];
/** `/auth/me` 响应：本人资料，额外包含 email。 */
export type AuthUser = components['schemas']['AuthUserDto'];
export type RegisterInput = components['schemas']['RegisterDto'];
export type LoginInput = components['schemas']['LoginDto'];
export type ChangePasswordInput = components['schemas']['ChangePasswordDto'];
export type ForgotPasswordInput = components['schemas']['ForgotPasswordDto'];
export type ResetPasswordInput = components['schemas']['ResetPasswordDto'];
export type ConfirmEmailVerificationInput = components['schemas']['ConfirmEmailVerificationDto'];
/** 密码 / 邮箱核验的脱敏一致响应：不含邮箱存在性或令牌。 */
export type AccountActionResponse = components['schemas']['AccountActionResponseDto'];
export type EmailVerificationConfirmResponse =
  components['schemas']['EmailVerificationConfirmResponseDto'];
export type ApiErrorBody = components['schemas']['ErrorResponseDto'];
export type HealthStatus = components['schemas']['HealthResponseDto'];
export type CitySummary = components['schemas']['CitySummaryDto'];
export type DeliveryPreview = components['schemas']['DeliveryPreviewResponseDto'];
export type Profile = components['schemas']['ProfileResponseDto'];
export type DeprecatedTaxonomy = components['schemas']['DeprecatedTaxonomyDto'];
export type DeprecatedTaxonomyItem = components['schemas']['DeprecatedTaxonomyItemDto'];
export type UpdateProfileInput = components['schemas']['UpdateProfileDto'];
export type AvatarComposition = components['schemas']['AvatarCompositionDto'];
export type AvatarCatalog = components['schemas']['AvatarCatalogDto'];
export type EncounterCard = components['schemas']['EncounterCardDto'];
export type DailyEncounters = components['schemas']['DailyEncountersDto'];
export interface EncounterDailyParams {
  cursor?: string;
  limit?: number;
}
export type EncounterPreferences = components['schemas']['EncounterPreferencesDto'];
export type EncounterPreferencesInput = components['schemas']['EncounterPreferencesInputDto'];
export type CreateEncounterInvitationInput = components['schemas']['CreateEncounterInvitationDto'];
export type EncounterInvitationResult = components['schemas']['EncounterInvitationResultDto'];
export type ReceptionMode = Profile['receptionMode'];
export type GenderValue = NonNullable<UpdateProfileInput['gender']>;
export type AgeBandValue = NonNullable<UpdateProfileInput['ageBand']>;
export type PostOfficeSummary = components['schemas']['PostOfficeSummaryDto'];
export type PostcardRecipient = components['schemas']['RecipientResponseDto'];
export type PostcardDraft = components['schemas']['PostcardDraftResponseDto'];
export type PostcardDetail = components['schemas']['PostcardDetailDto'];
export type PostcardSendResult = components['schemas']['SendPostcardResponseDto'];
export type PostcardInboxItem = components['schemas']['InboxItemDto'];
export type PostcardTransitItem = components['schemas']['TransitItemDto'];
export type PostcardArchiveItem = components['schemas']['ArchiveItemDto'];
export type PostcardArchivePage = components['schemas']['ArchivePageDto'];
export type CreatePostcardDraftInput = components['schemas']['CreatePostcardDraftDto'];
export type UpdatePostcardDraftInput = components['schemas']['UpdatePostcardDraftDto'];
export type StoryCity = components['schemas']['StoryCityDto'];
export type OwnStory = components['schemas']['OwnStoryDto'];
export type PublicStoryItem = components['schemas']['PublicStoryItemDto'];
export type PublicStoryList = components['schemas']['PublicStoryListDto'];
export type PublicStoryDetail = components['schemas']['PublicStoryDetailDto'];
export type LiteratureCard = components['schemas']['LiteratureCardDto'];
export type LiteratureList = components['schemas']['LiteratureListDto'];
export type LiteratureSimilarList = components['schemas']['LiteratureSimilarListDto'];
export type LiteratureSimilarStrategy = LiteratureSimilarList['strategy'];
export type LiteratureDetail = components['schemas']['LiteratureDetailDto'];
export type LiteratureIssue = components['schemas']['LiteratureIssueDto'];
export type LiteratureRecentIssues = components['schemas']['LiteratureRecentIssuesDto'];
export type LiteratureCalendar = components['schemas']['LiteratureCalendarDto'];
/** A-04 世界来信后台上下架（仅管理员）。 */
export type AdminLiteratureItem = components['schemas']['LiteratureModerationItemDto'];
export type AdminLiteratureList = components['schemas']['LiteratureModerationListDto'];
export type AdminLiteratureActionInput = components['schemas']['LiteratureModerationActionDto'];
export type AdminLiteratureActionResult =
  components['schemas']['LiteratureModerationActionResponseDto'];
export type ModerationStoryItem = components['schemas']['ModerationStoryItemDto'];
export type ModerationQueue = components['schemas']['ModerationQueueDto'];
export type ModerationPublishedStoryItem = components['schemas']['ModerationPublishedStoryItemDto'];
export type ModerationPublishedList = components['schemas']['ModerationPublishedListDto'];
export type CreateStoryInput = components['schemas']['CreateStoryDto'];
export type UpdateStoryInput = components['schemas']['UpdateStoryDto'];
export type StoryDecisionInput = components['schemas']['StoryDecisionDto'];
export type StoryDecisionResult = components['schemas']['StoryDecisionResponseDto'];
export type DiscoveryCity = components['schemas']['DiscoveryCityDto'];
export type CityMemoryItem = components['schemas']['CityMemoryItemDto'];
export type CityMemoryList = components['schemas']['CityMemoryListDto'];
export type PassageSummary = components['schemas']['PassageSummaryDto'];
export type PassageSourceStory = components['schemas']['PassageSourceStoryDto'];
export type PassageList = components['schemas']['PassageListDto'];
export type PassageKind = PassageSummary['kind'];
export type PassageProgressStatus = PassageSummary['progressStatus'];
export type PassageConsentState = PassageSummary['me']['consentState'];
export type InvitationStory = components['schemas']['InvitationStoryDto'];
export type InvitationPreviousPassage = components['schemas']['InvitationPreviousPassageDto'];
export type InvitationCounterpart = components['schemas']['InvitationCounterpartDto'];
export type Invitation = components['schemas']['InvitationDto'];
export type PassageJourney = components['schemas']['PassageJourneyDto'];
export type PassageJourneyList = components['schemas']['PassageJourneyListDto'];
export type JourneyTimeline = components['schemas']['JourneyTimelineDto'];
export type JourneyEvent = components['schemas']['JourneyEventDto'];
export type JourneyExchangeItem = components['schemas']['JourneyExchangeItemDto'];
export type PassageLineage = components['schemas']['PassageLineageDto'];
export type DeliveryProgress = components['schemas']['DeliveryProgressDto'];
export type DeliveryDirectionState = DeliveryProgress['selfState'];
/** 邀请列表范围：待处理，或最近 30 天已结束。 */
export type InvitationListState = 'PENDING' | 'CLOSED';
export type InvitationList = components['schemas']['InvitationListDto'];
export type InvitationActionResponse = components['schemas']['InvitationActionResponseDto'];
export type CreateInvitationInput = components['schemas']['CreateInvitationDto'];
export type CreateContinuationInvitationInput =
  components['schemas']['CreateContinuationInvitationDto'];
export type StoryInviteOptInInput = components['schemas']['StoryInviteOptInDto'];
export type StoryInviteOptInResponse = components['schemas']['StoryInviteOptInResponseDto'];
export type StoryPrivacyFinding = components['schemas']['StoryPrivacyFindingDto'];
export type StoryPrivacyCheckResult = components['schemas']['StoryPrivacyCheckResponseDto'];
export type BlockedUser = components['schemas']['BlockedUserDto'];
export type BlockList = components['schemas']['BlockListDto'];
export type BlockUserInput = components['schemas']['BlockUserDto'];
export type PenpalCity = components['schemas']['PenpalCityDto'];
export type PenpalCounterpart = components['schemas']['PenpalCounterpartDto'];
export type PenpalActive = components['schemas']['PenpalActiveDto'];
export type PenpalPending = components['schemas']['PenpalPendingDto'];
export type PenpalOverview = components['schemas']['PenpalOverviewDto'];
export type PenpalConsentInput = components['schemas']['PenpalConsentDto'];
export type PenpalConsentResult = components['schemas']['PenpalConsentResultDto'];
export type CreatePenpalPassageInput = components['schemas']['CreatePenpalPassageDto'];
export type CreateReportInput = components['schemas']['CreateReportDto'];
export type ReportCreated = components['schemas']['ReportCreatedDto'];
export type MyReport = components['schemas']['MyReportDto'];
export type MyReportList = components['schemas']['MyReportListDto'];
export type ReportStory = components['schemas']['ReportStoryDto'];
export type ReportReporter = components['schemas']['ReportReporterDto'];
export type ReportTarget = components['schemas']['ReportTargetDto'];
export type ReportReasonCount = components['schemas']['ReportReasonCountDto'];
export type ReportGroupMember = components['schemas']['ReportGroupMemberDto'];
export type ReportGroup = components['schemas']['ReportGroupDto'];
export type Report = components['schemas']['ReportDto'];
export type ReportList = components['schemas']['ReportListDto'];
export type ReportDecisionInput = components['schemas']['ReportDecisionDto'];
export type ReportDecisionResult = components['schemas']['ReportDecisionResponseDto'];
export type BatchReportDecisionInput = components['schemas']['BatchReportDecisionDto'];
export type BatchReportDecisionResult = components['schemas']['BatchReportDecisionResponseDto'];
export type ReportEvidence = components['schemas']['ReportEvidenceDto'];
export type ReportEvidenceMetadata = components['schemas']['ReportEvidenceMetadataDto'];
export type PersonalMemory = components['schemas']['PersonalMemoryDto'];
export type PersonalMemoryList = components['schemas']['PersonalMemoryListDto'];
export type PersonalMemoryExport = components['schemas']['PersonalMemoryExportDto'];
export type PersonalMemoryExportItem = components['schemas']['PersonalMemoryExportItemDto'];
export type CreatePersonalMemoryInput = components['schemas']['CreatePersonalMemoryDto'];
export type UpdatePersonalMemoryInput = components['schemas']['UpdatePersonalMemoryDto'];
export type DiaryCity = components['schemas']['DiaryCityDto'];
export type DiarySummary = components['schemas']['DiarySummaryDto'];
export type DiaryList = components['schemas']['DiaryListDto'];
export type DiaryPostcard = components['schemas']['DiaryPostcardDto'];
export type DiaryDetail = components['schemas']['DiaryDetailDto'];
export type SharedSpace = components['schemas']['SharedSpaceDto'];
export type SharedSpaceList = components['schemas']['SharedSpaceListDto'];
export type SharedSpaceInvitation = components['schemas']['SharedSpaceInvitationDto'];
export type SharedSpaceInvitationList = components['schemas']['SharedSpaceInvitationListDto'];
export type CreateSharedSpaceInput = components['schemas']['CreateSharedSpaceDto'];
export type SharedSpaceCandidate = components['schemas']['SharedSpaceCandidateDto'];
export type SharedSpaceCandidateList = components['schemas']['SharedSpaceCandidateListDto'];
export type NotebookShelf = components['schemas']['NotebookShelfDto'];
export type AnnualVolume = components['schemas']['AnnualVolumeDto'];
export type AnnualVolumeDetail = components['schemas']['AnnualVolumeDetailDto'];
export type AnnualVolumeSeal = components['schemas']['AnnualVolumeSealDto'];
export type NotebookVolumeExport = components['schemas']['NotebookVolumeExportDto'];
export type NotebookVolumeExportMeta = components['schemas']['NotebookVolumeExportMetaDto'];
export type NotebookVolumeExportChapter = components['schemas']['NotebookVolumeExportChapterDto'];
export type NotebookVolumeExportItem = components['schemas']['NotebookVolumeExportItemDto'];
export type NotebookVolumeExportSurprise = components['schemas']['NotebookVolumeExportSurpriseDto'];
export type VolumeManifestSummary = components['schemas']['VolumeManifestSummaryDto'];
export type VolumeManifestQuarterSummary =
  components['schemas']['VolumeManifestQuarterSummaryDto'];
export type ConfirmVolumeSealInput = components['schemas']['ConfirmVolumeSealDto'];
export type UpdateVolumeChapterTitleInput = components['schemas']['UpdateVolumeChapterTitleDto'];
export type UpdateAnnualVolumeBindingInput = components['schemas']['UpdateAnnualVolumeBindingDto'];
export type NotebookChapter = components['schemas']['NotebookChapterDto'];
export type NotebookEntry = components['schemas']['NotebookEntryDto'];
export type NotebookEntryList = components['schemas']['NotebookEntryListDto'];
export type NotebookPostcardReference = components['schemas']['NotebookPostcardReferenceDto'];
export type NotebookPostcardCandidate = components['schemas']['NotebookPostcardCandidateDto'];
export type NotebookPostcardCandidateList =
  components['schemas']['NotebookPostcardCandidateListDto'];
export type NotebookPageOrderItem = components['schemas']['NotebookPageOrderItemDto'];
export type CreateNotebookEntryInput = components['schemas']['CreateNotebookEntryDto'];
export type UpdateNotebookEntryInput = components['schemas']['UpdateNotebookEntryDto'];
export type NotebookSurprise = components['schemas']['NotebookSurpriseDto'];
export type NotebookSurpriseSummary = components['schemas']['NotebookSurpriseSummaryDto'];
export type CreateNotebookSurpriseInput = components['schemas']['CreateNotebookSurpriseDto'];
export type UpdateNotebookSurpriseInput = components['schemas']['UpdateNotebookSurpriseDto'];
export type MediaUpload = components['schemas']['MediaUploadResponseDto'];

export interface NotebookEntryListParams {
  state?: 'ALL' | 'DRAFT' | 'PUBLISHED';
  query?: string;
  chapterId?: string;
}
export type NotificationTarget = components['schemas']['NotificationTargetDto'];
export type Notification = components['schemas']['NotificationDto'];
export type NotificationList = components['schemas']['NotificationListDto'];
export type NotificationUnreadCount = components['schemas']['NotificationUnreadCountDto'];
export type NotificationDismissResult =
  components['schemas']['NotificationDismissResponseDto'];
export type AdminUser = components['schemas']['AdminUserDto'];
export type AdminUserList = components['schemas']['AdminUserListDto'];
/** 管理台登录请求：独立 admins 账号池，与 C 端 users 无关。 */
export type AdminLoginInput = components['schemas']['AdminLoginDto'];
/** 管理台登录响应：不包含 email。 */
export type AdminSession = components['schemas']['AdminSessionDto'];
/** `/admin/auth/me` 响应：唯一返回管理员本人 email 的接口。 */
export type AdminMe = components['schemas']['AdminMeDto'];
export type AdminRole = AdminSession['role'];
export type AdminAccount = components['schemas']['AdminAccountDto'];
export type AdminAccountList = components['schemas']['AdminAccountListDto'];
export type CreateAdminAccountInput = components['schemas']['CreateAdminAccountDto'];
export type UpdateAdminAccountInput = components['schemas']['UpdateAdminAccountDto'];
/** 账号能力限制单（不可变追加，解除只写 lifted* 字段）。 */
export type AccountRestrictionOrder = components['schemas']['RestrictionOrderDto'];
export type AccountRestrictionType = AccountRestrictionOrder['type'];
export type UserRestrictions = components['schemas']['UserRestrictionsDto'];
export type IssueRestrictionInput = components['schemas']['IssueRestrictionDto'];
export type LiftRestrictionInput = components['schemas']['LiftRestrictionDto'];

/** A-05 六类只读审计检索：统一时间窗 / 操作人 / 动作 / 目标 / keyset 游标参数。 */
export interface AdminAuditParams {
  /** 时间下界（含），ISO 8601 */
  from?: string;
  /** 时间上界（含），ISO 8601；不得早于 from */
  to?: string;
  actorAdminId?: string;
  action?: string;
  targetId?: string;
  cursor?: string;
  limit?: number;
}
export type AdminAuditAccountItem = components['schemas']['AdminAccountAuditItemDto'];
export type AdminAuditAccountList = components['schemas']['AdminAccountAuditListDto'];
export type AdminAuditRestrictionItem = components['schemas']['RestrictionAuditItemDto'];
export type AdminAuditRestrictionList = components['schemas']['RestrictionAuditListDto'];
export type AdminAuditStoryReviewItem = components['schemas']['StoryReviewAuditItemDto'];
export type AdminAuditStoryReviewList = components['schemas']['StoryReviewAuditListDto'];
/** 隐私反推红线：仅脱敏举报编号、查阅管理员与时间。 */
export type AdminAuditEvidenceAccessItem = components['schemas']['EvidenceAccessAuditItemDto'];
export type AdminAuditEvidenceAccessList = components['schemas']['EvidenceAccessAuditListDto'];
export type AdminAuditLiteratureItem = components['schemas']['LiteratureAuditItemDto'];
export type AdminAuditLiteratureList = components['schemas']['LiteratureAuditListDto'];
export type TaxonomyAuditSnapshot = components['schemas']['TaxonomyAuditSnapshotDto'];
export type AdminAuditTaxonomyItem = components['schemas']['TaxonomyAuditItemDto'];
export type AdminAuditTaxonomyList = components['schemas']['TaxonomyAuditListDto'];
/** A-07 兴趣话题与语言动态词表。 */
export type PublicTaxonomyItem = components['schemas']['PublicTaxonomyItemDto'];
export type PublicTaxonomy = components['schemas']['PublicTaxonomyResponseDto'];
export type TaxonomyKind = PublicTaxonomyItem['kind'];
export type AdminTaxonomyItem = components['schemas']['AdminTaxonomyItemDto'];
export type AdminTaxonomyList = components['schemas']['AdminTaxonomyListDto'];
export type CreateTaxonomyInput = components['schemas']['CreateTaxonomyItemDto'];
export type UpdateTaxonomyInput = components['schemas']['UpdateTaxonomyItemDto'];
export interface AdminTaxonomyListParams {
  kind?: TaxonomyKind;
  isActive?: boolean;
}
export type DisclosedMetricCount = components['schemas']['DisclosedCountDto'];
export type AdminMetricsCityDistribution = components['schemas']['CityMetricDistributionDto'];
export type AdminMetricsOverview = components['schemas']['AdminMetricsOverviewDto'];
export type AdminMetricsDeliveryDistribution =
  components['schemas']['AdminMetricsDeliveryDistributionDto'];

export interface AdminMetricsDeliveryParams {
  date?: string;
}

export interface AdminMetricsOverviewParams extends AdminMetricsDeliveryParams {
  days?: number;
}

export interface PostcardListParams {
  limit?: number;
  offset?: number;
}

export interface PostcardArchiveParams {
  direction?: 'received' | 'sent';
  /** 半开区间开始（含），ISO 8601 */
  from: string;
  /** 半开区间结束（不含），ISO 8601 */
  to: string;
  limit?: number;
  cursor?: string;
}

export interface StoryListParams {
  cityId?: string;
  topic?: string;
  /** 文学心境（大写机器值或小写 kebab-case）；服务端映射为固定主题标签集合。 */
  mood?: string;
  /** 自然语言语义搜索；服务端向量化排序，失败降级关键词检索。 */
  q?: string;
  /** 相似故事推荐：以该公开故事为参照（不含参照本身）。 */
  similarTo?: string;
  cursor?: string;
  limit?: number;
}

export interface ModerationQueueParams {
  cursor?: string;
  limit?: number;
}

export interface ModerationPublishedParams {
  cityId?: string;
  /** 发布时间下界（含），ISO 8601 */
  publishedFrom?: string;
  /** 发布时间上界（含），ISO 8601；不得早于 publishedFrom */
  publishedTo?: string;
  cursor?: string;
  limit?: number;
}

export interface LiteratureListParams {
  form?: string;
  mood?: string;
  cursor?: string;
  limit?: number;
}

export interface LiteratureSimilarParams {
  limit?: number;
}

export interface LiteratureRecentIssuesParams {
  limit?: number;
}

export interface AdminLiteratureListParams {
  status?: 'ONLINE' | 'TAKEN_DOWN';
  query?: string;
}

export interface CityMemoryParams {
  topic?: string;
  /** 文学心境（大写机器值或小写 kebab-case）；服务端映射为固定主题标签集合。 */
  mood?: string;
}

export interface PassageListParams {
  status?: 'ALL' | PassageProgressStatus;
}

export interface ReportListParams {
  status?: 'OPEN' | 'ALL';
  limit?: number;
  offset?: number;
  grouped?: boolean;
}

export interface NotificationListParams {
  cursor?: string;
  limit?: number;
}

export interface AdminUserListParams {
  query?: string;
  cursor?: string;
  limit?: number;
}

/** 服务端错误码在前端唯一映射；未知状态仍保留 HTTP 状态码用于诊断。 */
export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly requestId: string | undefined;
  readonly details: string[] | undefined;

  constructor(code: string, status: number, message: string, requestId?: string, details?: string[]) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.requestId = requestId;
    this.details = details;
  }

  get isUnauthorized(): boolean {
    return this.status === 401;
  }
}

export interface ApiClientOptions {
  /** 同源部署时留空；开发环境由 Vite 代理 /api 到 API。 */
  baseUrl?: string;
  fetchImpl?: typeof fetch;
}

export interface ApiClient {
  me(): Promise<AuthUser>;
  register(input: RegisterInput): Promise<AuthSessionUser>;
  login(input: LoginInput): Promise<AuthSessionUser>;
  logout(): Promise<void>;
  /** 修改密码：成功后服务端轮换会话 Cookie，其他活动会话全部失效。 */
  changePassword(input: ChangePasswordInput): Promise<AuthSessionUser>;
  /** 忘记密码：对已注册与未注册邮箱返回一致脱敏响应。 */
  forgotPassword(input: ForgotPasswordInput): Promise<AccountActionResponse>;
  resetPassword(input: ResetPasswordInput): Promise<AccountActionResponse>;
  sendEmailVerification(): Promise<AccountActionResponse>;
  confirmEmailVerification(input: ConfirmEmailVerificationInput): Promise<EmailVerificationConfirmResponse>;
  health(): Promise<HealthStatus>;
  cities(query?: string): Promise<CitySummary[]>;
  /** G-03 公开只读试算：两城慢邮距离与时效，不关联账号，响应不含经纬度。 */
  deliveryPreview(originCityId: string, destinationCityId: string): Promise<DeliveryPreview>;
  profileMe(): Promise<Profile>;
  updateProfile(input: UpdateProfileInput): Promise<Profile>;
  avatarCatalog(): Promise<AvatarCatalog>;
  encountersDaily(params?: EncounterDailyParams): Promise<DailyEncounters>;
  createEncounterInvitation(input: CreateEncounterInvitationInput): Promise<EncounterInvitationResult>;
  postOfficeSummary(): Promise<PostOfficeSummary>;
  postcardRecipients(passageId?: string): Promise<PostcardRecipient[]>;
  postcardDrafts(params?: PostcardListParams): Promise<PostcardDraft[]>;
  postcardDraft(id: string): Promise<PostcardDraft>;
  createPostcardDraft(input: CreatePostcardDraftInput): Promise<PostcardDraft>;
  updatePostcardDraft(id: string, input: UpdatePostcardDraftInput): Promise<PostcardDraft>;
  deletePostcardDraft(id: string): Promise<void>;
  sendPostcardDraft(id: string, idempotencyKey?: string): Promise<PostcardSendResult>;
  transitPostcards(params?: PostcardListParams): Promise<PostcardTransitItem[]>;
  inboxPostcards(params?: PostcardListParams): Promise<PostcardInboxItem[]>;
  postcardArchive(params: PostcardArchiveParams): Promise<PostcardArchivePage>;
  postcardDetail(id: string): Promise<PostcardDetail>;
  stories(params?: StoryListParams): Promise<PublicStoryList>;
  storyDetail(id: string): Promise<PublicStoryDetail>;
  literature(params?: LiteratureListParams): Promise<LiteratureList>;
  literatureSimilar(
    workId: string,
    params?: LiteratureSimilarParams,
  ): Promise<LiteratureSimilarList>;
  literatureDetail(workId: string): Promise<LiteratureDetail>;
  literatureCurrentIssue(): Promise<LiteratureIssue>;
  literatureIssue(date: string): Promise<LiteratureIssue>;
  literatureCalendar(month: string): Promise<LiteratureCalendar>;
  literatureRecentIssues(params?: LiteratureRecentIssuesParams): Promise<LiteratureRecentIssues>;
  cityMemories(params?: CityMemoryParams): Promise<CityMemoryList>;
  myStories(): Promise<OwnStory[]>;
  myStory(id: string): Promise<OwnStory>;
  createStory(input: CreateStoryInput): Promise<OwnStory>;
  updateStory(id: string, input: UpdateStoryInput): Promise<OwnStory>;
  deleteStory(id: string): Promise<void>;
  checkStoryPrivacy(id: string): Promise<StoryPrivacyCheckResult>;
  submitStory(id: string): Promise<OwnStory>;
  withdrawStory(id: string): Promise<OwnStory>;
  setStoryInviteOptIn(
    id: string,
    input: StoryInviteOptInInput,
  ): Promise<StoryInviteOptInResponse>;
  invitations(state?: InvitationListState): Promise<InvitationList>;
  passageJourney(id: string): Promise<PassageJourney>;
  passageJourneys(ids: string[]): Promise<PassageJourneyList>;
  passageTimeline(
    id: string,
    options?: { cursor?: string | null; limit?: number },
  ): Promise<JourneyTimeline>;
  passageLineage(id: string, options?: { cursor?: string | null }): Promise<PassageLineage>;
  createInvitation(input: CreateInvitationInput): Promise<Invitation>;
  acceptInvitation(id: string): Promise<PassageSummary>;
  declineInvitation(id: string): Promise<InvitationActionResponse>;
  cancelInvitation(id: string): Promise<InvitationActionResponse>;
  moderationQueue(params?: ModerationQueueParams): Promise<ModerationQueue>;
  moderationPublishedStories(params?: ModerationPublishedParams): Promise<ModerationPublishedList>;
  decideStory(id: string, input: StoryDecisionInput): Promise<StoryDecisionResult>;
  createReport(input: CreateReportInput): Promise<ReportCreated>;
  myReports(): Promise<MyReportList>;
  moderationReports(params?: ReportListParams): Promise<ReportList>;
  decideReport(id: string, input: ReportDecisionInput): Promise<ReportDecisionResult>;
  batchDecideReports(input: BatchReportDecisionInput): Promise<BatchReportDecisionResult>;
  reportEvidence(id: string): Promise<ReportEvidence>;
  passages(params?: PassageListParams): Promise<PassageList>;
  passageDetail(id: string): Promise<PassageSummary>;
  continuePassage(
    id: string,
    input: CreateContinuationInvitationInput,
  ): Promise<Invitation>;
  pausePassage(id: string): Promise<PassageSummary>;
  resumePassage(id: string): Promise<PassageSummary>;
  completePassage(id: string): Promise<PassageSummary>;
  endPassage(id: string): Promise<PassageSummary>;
  archivePassage(id: string): Promise<PassageSummary>;
  unarchivePassage(id: string): Promise<PassageSummary>;
  blockedUsers(): Promise<BlockList>;
  blockUser(input: BlockUserInput): Promise<BlockedUser>;
  unblockUser(userId: string): Promise<void>;
  penpals(): Promise<PenpalOverview>;
  consentPenpal(input: PenpalConsentInput): Promise<PenpalConsentResult>;
  revokePenpalConsent(counterpartId: string): Promise<void>;
  createPenpalPassage(
    counterpartId: string,
    input: CreatePenpalPassageInput,
  ): Promise<PassageSummary>;
  personalMemories(query?: { limit?: number; offset?: number }): Promise<PersonalMemoryList>;
  /** U-18：实时导出本人私人手记脱敏静态归档。 */
  exportPersonalMemories(): Promise<PersonalMemoryExport>;
  createPersonalMemory(input: CreatePersonalMemoryInput): Promise<PersonalMemory>;
  updatePersonalMemory(
    id: string,
    input: UpdatePersonalMemoryInput,
  ): Promise<PersonalMemory>;
  deletePersonalMemory(id: string): Promise<void>;
  diaries(query?: { limit?: number; offset?: number }): Promise<DiaryList>;
  diary(id: string): Promise<DiaryDetail>;
  sharedSpaces(): Promise<SharedSpaceList>;
  sharedSpace(id: string): Promise<SharedSpace>;
  createSharedSpace(input: CreateSharedSpaceInput): Promise<SharedSpace>;
  /** U-16 定向候选：互为信友或已完成共途、未封锁且无开放书房的对象。 */
  notebookCandidates(): Promise<SharedSpaceCandidateList>;
  notebookInvitations(): Promise<SharedSpaceInvitationList>;
  acceptNotebookInvitation(id: string): Promise<SharedSpace>;
  cancelNotebookInvitation(id: string): Promise<SharedSpaceInvitation>;
  /** 结束共同书写：任一方即可，幂等；结束后一切内容写入关闭、历史只读。 */
  endSharedSpace(spaceId: string): Promise<SharedSpace>;
  notebookShelf(spaceId: string): Promise<NotebookShelf>;
  createAnnualVolume(spaceId: string): Promise<AnnualVolume>;
  notebookVolume(spaceId: string, volumeId: string): Promise<AnnualVolumeDetail>;
  /** U-18：导出终态年度书册（SEALED / FROZEN_UNSEALED / CLOSED_UNSEALED）脱敏静态归档。 */
  exportNotebookVolume(spaceId: string, volumeId: string): Promise<NotebookVolumeExport>;
  /** O-06：开放期 / 整理期定制年册装帧（封面预设、书名、题词与季度章名）。 */
  updateVolumeBinding(
    spaceId: string,
    volumeId: string,
    input: UpdateAnnualVolumeBindingInput,
  ): Promise<AnnualVolumeDetail>;
  /** 确认合册版本：只传服务端下发的 manifestHash；单票不会封存。 */
  confirmVolumeSeal(
    spaceId: string,
    volumeId: string,
    input: ConfirmVolumeSealInput,
  ): Promise<AnnualVolumeDetail>;
  notebookChapter(
    spaceId: string,
    volumeId: string,
    chapterId: string,
  ): Promise<NotebookChapter>;
  listNotebookEntries(
    spaceId: string,
    volumeId: string,
    params?: NotebookEntryListParams,
  ): Promise<NotebookEntryList>;
  createNotebookEntry(
    spaceId: string,
    volumeId: string,
    input: CreateNotebookEntryInput,
  ): Promise<NotebookEntry>;
  notebookEntry(spaceId: string, volumeId: string, entryId: string): Promise<NotebookEntry>;
  updateNotebookEntry(
    spaceId: string,
    volumeId: string,
    entryId: string,
    input: UpdateNotebookEntryInput,
  ): Promise<NotebookEntry>;
  publishNotebookEntry(
    spaceId: string,
    volumeId: string,
    entryId: string,
  ): Promise<NotebookEntry>;
  /** 作者撤回自己已发布的书页：不删除行、不清除 sealedAt，重复撤回幂等。 */
  withdrawNotebookEntry(
    spaceId: string,
    volumeId: string,
    entryId: string,
  ): Promise<NotebookEntry>;
  /** 为书页创建隐藏附页：接收人由服务端推导，返回作者预览。 */
  createNotebookSurprise(
    spaceId: string,
    volumeId: string,
    entryId: string,
    input: CreateNotebookSurpriseInput,
  ): Promise<NotebookSurprise>;
  /** 作者预览或接收人到期读取；未解锁 / 失权统一 404。 */
  notebookSurprise(
    spaceId: string,
    volumeId: string,
    surpriseId: string,
  ): Promise<NotebookSurprise>;
  /** 到期前修改载荷或解锁计划；expectedVersion 不一致返回 409。 */
  updateNotebookSurprise(
    spaceId: string,
    volumeId: string,
    surpriseId: string,
    input: UpdateNotebookSurpriseInput,
  ): Promise<NotebookSurprise>;
  /** 可珍藏的邮局明信片：两人之间已送达且当前可读、且本册尚未珍藏。 */
  listPostcardCandidates(
    spaceId: string,
    volumeId: string,
  ): Promise<NotebookPostcardCandidateList>;
  /** 单方珍藏一封明信片：只传源信 ID，入册时间与稳定序由服务端决定。 */
  treasurePostcard(
    spaceId: string,
    volumeId: string,
    postcardId: string,
  ): Promise<NotebookPostcardReference>;
  /** 上传私有媒体：文件字节按原始二进制流发送，fileName 走 query。 */
  uploadMedia(file: Blob, fileName: string): Promise<MediaUpload>;
  notifications(params?: NotificationListParams): Promise<NotificationList>;
  notificationUnreadCount(): Promise<NotificationUnreadCount>;
  dismissNotification(id: string): Promise<NotificationDismissResult>;
  adminUsers(params?: AdminUserListParams): Promise<AdminUserList>;
  adminUserRestrictions(userId: string): Promise<UserRestrictions>;
  issueAdminRestriction(userId: string, input: IssueRestrictionInput): Promise<AccountRestrictionOrder>;
  liftAdminRestriction(id: string, input: LiftRestrictionInput): Promise<AccountRestrictionOrder>;
  adminLogin(input: AdminLoginInput): Promise<AdminSession>;
  adminLogout(): Promise<void>;
  adminMe(): Promise<AdminMe>;
  adminAccounts(): Promise<AdminAccountList>;
  createAdminAccount(input: CreateAdminAccountInput): Promise<AdminAccount>;
  updateAdminAccount(id: string, input: UpdateAdminAccountInput): Promise<AdminAccount>;
  /** A-04：世界来信作品列表（标题、作者、公有领域依据与上线状态）。 */
  adminLiterature(params?: AdminLiteratureListParams): Promise<AdminLiteratureList>;
  /** A-04：一键下架；撤销当前公开授权并写入只追加审计，重复下架 409。 */
  takedownLiterature(workId: string, input?: AdminLiteratureActionInput): Promise<AdminLiteratureActionResult>;
  /** A-04：恢复上线；重新授予公开授权并写入只追加审计，重复恢复 409。 */
  restoreLiterature(workId: string, input?: AdminLiteratureActionInput): Promise<AdminLiteratureActionResult>;
  /** A-05：后台账号运维审计（只读）。 */
  adminAuditAccounts(params?: AdminAuditParams): Promise<AdminAuditAccountList>;
  /** A-05：用户能力限制单审计（只读，不含邮箱）。 */
  adminAuditRestrictions(params?: AdminAuditParams): Promise<AdminAuditRestrictionList>;
  /** A-05：城市故事审核 / 巡检审计（只读）。 */
  adminAuditStoryReviews(params?: AdminAuditParams): Promise<AdminAuditStoryReviewList>;
  /** A-05：私人取证查阅留痕（只读脱敏，绝不含 postcardId / reporterId / 摘要 / 邮箱）。 */
  adminAuditEvidenceAccess(params?: AdminAuditParams): Promise<AdminAuditEvidenceAccessList>;
  /** A-05：世界来信上下架审计（只读）。 */
  adminAuditLiterature(params?: AdminAuditParams): Promise<AdminAuditLiteratureList>;
  /** A-05：词表变更审计（只读）。 */
  adminAuditTaxonomy(params?: AdminAuditParams): Promise<AdminAuditTaxonomyList>;
  /** A-07：公开只读启用词表（兴趣话题与语言）。 */
  taxonomy(): Promise<PublicTaxonomy>;
  /** A-07：管理台查询平台词表（含已停用项）。 */
  adminTaxonomy(params?: AdminTaxonomyListParams): Promise<AdminTaxonomyList>;
  /** A-07：管理台新增兴趣话题或语言词条（同事务写审计）。 */
  createAdminTaxonomy(input: CreateTaxonomyInput): Promise<AdminTaxonomyItem>;
  /** A-07：管理台修改词条标签/排序或软停用/重新启用（同事务写审计）。 */
  updateAdminTaxonomy(id: string, input: UpdateTaxonomyInput): Promise<AdminTaxonomyItem>;
  /** A-06：脱敏运行态势概览（只读离线快照）。 */
  adminMetricsOverview(params?: AdminMetricsOverviewParams): Promise<AdminMetricsOverview>;
  /** A-06：慢邮 12–120h 时效分布与投递延迟监控（只读离线快照）。 */
  adminMetricsDeliveryDistribution(
    params?: AdminMetricsDeliveryParams,
  ): Promise<AdminMetricsDeliveryDistribution>;
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  /** 原始字节请求体（媒体上传用），与 `body` 互斥。 */
  rawBody?: Blob;
  /** `rawBody` 的 Content-Type；缺省 application/octet-stream。 */
  contentType?: string;
  headers?: Record<string, string>;
}

const NOTEBOOK_ROOT = '/api/v1/memories/notebooks';
const spacesPath = (spaceId?: string): string =>
  spaceId ? `${NOTEBOOK_ROOT}/spaces/${encodeURIComponent(spaceId)}` : `${NOTEBOOK_ROOT}/spaces`;
const volumesPath = (spaceId: string, volumeId?: string): string =>
  volumeId
    ? `${spacesPath(spaceId)}/volumes/${encodeURIComponent(volumeId)}`
    : `${spacesPath(spaceId)}/volumes`;
const entriesPath = (spaceId: string, volumeId: string): string =>
  `${volumesPath(spaceId, volumeId)}/entries`;

export function createApiClient(options: ApiClientOptions = {}): ApiClient {
  const baseUrl = (options.baseUrl ?? '').replace(/\/$/, '');
  const doFetch = options.fetchImpl ?? globalThis.fetch;

  async function request<T>(path: string, init: RequestOptions = {}): Promise<T> {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      ...(init.headers ?? {}),
    };
    if (init.rawBody !== undefined) {
      headers['Content-Type'] = init.contentType ?? 'application/octet-stream';
    } else if (init.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }

    const response = await doFetch(`${baseUrl}${path}`, {
      method: init.method ?? 'GET',
      headers,
      credentials: 'include',
      ...(init.rawBody !== undefined
        ? { body: init.rawBody }
        : init.body !== undefined
          ? { body: JSON.stringify(init.body) }
          : {}),
    });

    if (response.status === 204) {
      return undefined as T;
    }

    const payload: unknown = await response.json().catch(() => null);

    if (!response.ok) {
      const errorBody = isErrorBody(payload) ? payload : undefined;
      throw new ApiError(
        errorBody?.code ?? 'NETWORK_ERROR',
        response.status,
        errorBody?.message ?? '请求未能完成，请稍后再试',
        errorBody?.requestId,
        errorBody?.details,
      );
    }

    return payload as T;
  }

  return {
    me: () => request<AuthUser>('/api/v1/auth/me'),
    register: (input) =>
      request<AuthSessionUser>('/api/v1/auth/register', { method: 'POST', body: input }),
    login: (input) => request<AuthSessionUser>('/api/v1/auth/login', { method: 'POST', body: input }),
    logout: () => request<void>('/api/v1/auth/logout', { method: 'POST' }),
    changePassword: (input) =>
      request<AuthSessionUser>('/api/v1/auth/password/change', { method: 'POST', body: input }),
    forgotPassword: (input) =>
      request<AccountActionResponse>('/api/v1/auth/password/forgot', { method: 'POST', body: input }),
    resetPassword: (input) =>
      request<AccountActionResponse>('/api/v1/auth/password/reset', { method: 'POST', body: input }),
    sendEmailVerification: () =>
      request<AccountActionResponse>('/api/v1/auth/email/verification/send', { method: 'POST' }),
    confirmEmailVerification: (input) =>
      request<EmailVerificationConfirmResponse>('/api/v1/auth/email/verification/confirm', {
        method: 'POST',
        body: input,
      }),
    health: () => request<HealthStatus>('/api/v1/health'),
    cities: (query) => {
      const trimmed = query?.trim();
      const suffix = trimmed ? `?query=${encodeURIComponent(trimmed)}` : '';
      return request<CitySummary[]>(`/api/v1/cities${suffix}`);
    },
    deliveryPreview: (originCityId, destinationCityId) =>
      request<DeliveryPreview>(
        withQuery('/api/v1/delivery/preview', { originCityId, destinationCityId }),
      ),
    profileMe: () => request<Profile>('/api/v1/profile/me'),
    updateProfile: (input) =>
      request<Profile>('/api/v1/profile/me', { method: 'PATCH', body: input }),
    avatarCatalog: () => request<AvatarCatalog>('/api/v1/avatar/catalog'),
    encountersDaily: (params) =>
      request<DailyEncounters>(withQuery('/api/v1/encounters/daily', params)),
    createEncounterInvitation: (input) =>
      request<EncounterInvitationResult>('/api/v1/encounters/invitations', { method: 'POST', body: input }),
    postOfficeSummary: () => request<PostOfficeSummary>('/api/v1/post-office/summary'),
    postcardRecipients: (passageId) =>
      request<PostcardRecipient[]>(
        withQuery('/api/v1/postcards/recipients', passageId ? { passageId } : undefined),
      ),
    postcardDrafts: (params) =>
      request<PostcardDraft[]>(withListQuery('/api/v1/postcards/drafts', params)),
    postcardDraft: (id) =>
      request<PostcardDraft>(`/api/v1/postcards/drafts/${encodeURIComponent(id)}`),
    createPostcardDraft: (input) =>
      request<PostcardDraft>('/api/v1/postcards/drafts', { method: 'POST', body: input }),
    updatePostcardDraft: (id, input) =>
      request<PostcardDraft>(`/api/v1/postcards/drafts/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: input,
      }),
    deletePostcardDraft: (id) =>
      request<void>(`/api/v1/postcards/drafts/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      }),
    sendPostcardDraft: (id, idempotencyKey) =>
      request<PostcardSendResult>(
        `/api/v1/postcards/drafts/${encodeURIComponent(id)}/send`,
        {
          method: 'POST',
          ...(idempotencyKey ? { headers: { 'Idempotency-Key': idempotencyKey } } : {}),
        },
      ),
    transitPostcards: (params) =>
      request<PostcardTransitItem[]>(withListQuery('/api/v1/postcards/transit', params)),
    inboxPostcards: (params) =>
      request<PostcardInboxItem[]>(withListQuery('/api/v1/postcards/inbox', params)),
    postcardArchive: (params) =>
      request<PostcardArchivePage>(withQuery('/api/v1/postcards/archive', params)),
    postcardDetail: (id) =>
      request<PostcardDetail>(`/api/v1/postcards/${encodeURIComponent(id)}`),
    stories: (params) =>
      request<PublicStoryList>(withQuery('/api/v1/stories', params)),
    storyDetail: (id) =>
      request<PublicStoryDetail>(`/api/v1/stories/${encodeURIComponent(id)}`),
    literature: (params) =>
      request<LiteratureList>(withQuery('/api/v1/literature', params)),
    literatureSimilar: (workId, params) =>
      request<LiteratureSimilarList>(
        withQuery(`/api/v1/literature/${encodeURIComponent(workId)}/similar`, params),
      ),
    literatureDetail: (workId) =>
      request<LiteratureDetail>(`/api/v1/literature/${encodeURIComponent(workId)}`),
    literatureCurrentIssue: () =>
      request<LiteratureIssue>('/api/v1/literature/issues/current'),
    literatureIssue: (date) =>
      request<LiteratureIssue>(`/api/v1/literature/issues/${encodeURIComponent(date)}`),
    literatureCalendar: (month) =>
      request<LiteratureCalendar>(
        `/api/v1/literature/issues/calendar?month=${encodeURIComponent(month)}`,
      ),
    literatureRecentIssues: (params) =>
      request<LiteratureRecentIssues>(
        withQuery('/api/v1/literature/issues/recent', params),
      ),
    cityMemories: (params) =>
      request<CityMemoryList>(withQuery('/api/v1/discovery/cities', params)),
    myStories: () => request<OwnStory[]>('/api/v1/stories/mine'),
    myStory: (id) =>
      request<OwnStory>(`/api/v1/stories/mine/${encodeURIComponent(id)}`),
    createStory: (input) =>
      request<OwnStory>('/api/v1/stories', { method: 'POST', body: input }),
    updateStory: (id, input) =>
      request<OwnStory>(`/api/v1/stories/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: input,
      }),
    deleteStory: (id) =>
      request<void>(`/api/v1/stories/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    checkStoryPrivacy: (id) =>
      request<StoryPrivacyCheckResult>(`/api/v1/stories/${encodeURIComponent(id)}/privacy-check`, {
        method: 'POST',
      }),
    submitStory: (id) =>
      request<OwnStory>(`/api/v1/stories/${encodeURIComponent(id)}/submit`, {
        method: 'POST',
      }),
    withdrawStory: (id) =>
      request<OwnStory>(`/api/v1/stories/${encodeURIComponent(id)}/withdraw`, {
        method: 'POST',
      }),
    setStoryInviteOptIn: (id, input) =>
      request<StoryInviteOptInResponse>(
        `/api/v1/stories/${encodeURIComponent(id)}/invite-opt-in`,
        { method: 'PATCH', body: input },
      ),
    invitations: (state) =>
      request<InvitationList>(
        state ? `/api/v1/invitations?state=${state}` : '/api/v1/invitations',
      ),
    passageJourney: (id) =>
      request<PassageJourney>(`/api/v1/passages/${encodeURIComponent(id)}/journey`),
    passageJourneys: (ids) =>
      request<PassageJourneyList>(
        `/api/v1/journeys?passageIds=${encodeURIComponent(ids.join(','))}`,
      ),
    passageLineage: (id, options) => {
      const suffix = options?.cursor ? `?cursor=${encodeURIComponent(options.cursor)}` : '';
      return request<PassageLineage>(
        `/api/v1/passages/${encodeURIComponent(id)}/lineage${suffix}`,
      );
    },
    passageTimeline: (id, options) => {
      const params = new URLSearchParams();
      if (options?.cursor) {
        params.set('cursor', options.cursor);
      }
      if (options?.limit) {
        params.set('limit', String(options.limit));
      }
      const suffix = params.toString() ? `?${params.toString()}` : '';
      return request<JourneyTimeline>(
        `/api/v1/passages/${encodeURIComponent(id)}/timeline${suffix}`,
      );
    },
    createInvitation: (input) =>
      request<Invitation>('/api/v1/invitations', { method: 'POST', body: input }),
    acceptInvitation: (id) =>
      request<PassageSummary>(`/api/v1/invitations/${encodeURIComponent(id)}/accept`, {
        method: 'POST',
      }),
    declineInvitation: (id) =>
      request<InvitationActionResponse>(
        `/api/v1/invitations/${encodeURIComponent(id)}/decline`,
        { method: 'POST' },
      ),
    cancelInvitation: (id) =>
      request<InvitationActionResponse>(
        `/api/v1/invitations/${encodeURIComponent(id)}/cancel`,
        { method: 'POST' },
      ),
    moderationQueue: (params) =>
      request<ModerationQueue>(withQuery('/api/v1/moderation/queue', params)),
    moderationPublishedStories: (params) =>
      request<ModerationPublishedList>(withQuery('/api/v1/moderation/stories/published', params)),
    decideStory: (id, input) =>
      request<StoryDecisionResult>(
        `/api/v1/moderation/stories/${encodeURIComponent(id)}/decision`,
        { method: 'POST', body: input },
      ),
    createReport: (input) =>
      request<ReportCreated>('/api/v1/safety/reports', { method: 'POST', body: input }),
    myReports: () => request<MyReportList>('/api/v1/safety/reports/mine'),
    moderationReports: (params) =>
      request<ReportList>(withQuery('/api/v1/moderation/reports', params)),
    decideReport: (id, input) =>
      request<ReportDecisionResult>(
        `/api/v1/moderation/reports/${encodeURIComponent(id)}/decision`,
        { method: 'POST', body: input },
      ),
    batchDecideReports: (input) =>
      request<BatchReportDecisionResult>('/api/v1/moderation/reports/batch-decision', {
        method: 'POST',
        body: input,
      }),
    reportEvidence: (id) =>
      request<ReportEvidence>(`/api/v1/moderation/reports/${encodeURIComponent(id)}/evidence`),
    passages: (params) =>
      request<PassageList>(withQuery('/api/v1/passages', params)),
    passageDetail: (id) =>
      request<PassageSummary>(`/api/v1/passages/${encodeURIComponent(id)}`),
    continuePassage: (id, input) =>
      request<Invitation>(
        `/api/v1/passages/${encodeURIComponent(id)}/continue`,
        { method: 'POST', body: input },
      ),
    pausePassage: (id) =>
      request<PassageSummary>(`/api/v1/passages/${encodeURIComponent(id)}/pause`, {
        method: 'POST',
      }),
    resumePassage: (id) =>
      request<PassageSummary>(`/api/v1/passages/${encodeURIComponent(id)}/resume`, {
        method: 'POST',
      }),
    completePassage: (id) =>
      request<PassageSummary>(`/api/v1/passages/${encodeURIComponent(id)}/complete`, {
        method: 'POST',
      }),
    endPassage: (id) =>
      request<PassageSummary>(`/api/v1/passages/${encodeURIComponent(id)}/end`, {
        method: 'POST',
      }),
    archivePassage: (id) =>
      request<PassageSummary>(`/api/v1/passages/${encodeURIComponent(id)}/archive`, {
        method: 'POST',
      }),
    unarchivePassage: (id) =>
      request<PassageSummary>(`/api/v1/passages/${encodeURIComponent(id)}/archive`, {
        method: 'DELETE',
      }),
    blockedUsers: () => request<BlockList>('/api/v1/safety/blocks'),
    blockUser: (input) =>
      request<BlockedUser>('/api/v1/safety/blocks', { method: 'POST', body: input }),
    unblockUser: (userId) =>
      request<void>(`/api/v1/safety/blocks/${encodeURIComponent(userId)}`, {
        method: 'DELETE',
      }),
    penpals: () => request<PenpalOverview>('/api/v1/penpals'),
    consentPenpal: (input) =>
      request<PenpalConsentResult>('/api/v1/penpals/consent', {
        method: 'POST',
        body: input,
      }),
    revokePenpalConsent: (counterpartId) =>
      request<void>(`/api/v1/penpals/${encodeURIComponent(counterpartId)}/consent`, {
        method: 'DELETE',
      }),
    createPenpalPassage: (counterpartId, input) =>
      request<PassageSummary>(
        `/api/v1/penpals/${encodeURIComponent(counterpartId)}/passages`,
        { method: 'POST', body: input },
      ),
    personalMemories: (query) => {
      const params = new URLSearchParams();
      if (query?.limit !== undefined) {
        params.set('limit', String(query.limit));
      }
      if (query?.offset !== undefined) {
        params.set('offset', String(query.offset));
      }
      const suffix = params.toString();
      return request<PersonalMemoryList>(
        `/api/v1/memories/personal${suffix ? `?${suffix}` : ''}`,
      );
    },
    exportPersonalMemories: () => request<PersonalMemoryExport>('/api/v1/memories/personal/export'),
    createPersonalMemory: (input) =>
      request<PersonalMemory>('/api/v1/memories/personal', {
        method: 'POST',
        body: input,
      }),
    updatePersonalMemory: (id, input) =>
      request<PersonalMemory>(
        `/api/v1/memories/personal/${encodeURIComponent(id)}`,
        { method: 'PATCH', body: input },
      ),
    deletePersonalMemory: (id) =>
      request<void>(`/api/v1/memories/personal/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      }),
    diaries: (query) => request<DiaryList>(withQuery('/api/v1/memories/diaries', query)),
    diary: (id) =>
      request<DiaryDetail>(`/api/v1/memories/diaries/${encodeURIComponent(id)}`),
    sharedSpaces: () => request<SharedSpaceList>(spacesPath()),
    sharedSpace: (id) => request<SharedSpace>(spacesPath(id)),
    createSharedSpace: (input) =>
      request<SharedSpace>(spacesPath(), { method: 'POST', body: input }),
    notebookCandidates: () =>
      request<SharedSpaceCandidateList>(`${NOTEBOOK_ROOT}/candidates`),
    notebookInvitations: () =>
      request<SharedSpaceInvitationList>(`${NOTEBOOK_ROOT}/invitations`),
    acceptNotebookInvitation: (id) =>
      request<SharedSpace>(
        `${NOTEBOOK_ROOT}/invitations/${encodeURIComponent(id)}/accept`,
        { method: 'POST' },
      ),
    cancelNotebookInvitation: (id) =>
      request<SharedSpaceInvitation>(
        `${NOTEBOOK_ROOT}/invitations/${encodeURIComponent(id)}/cancel`,
        { method: 'POST' },
      ),
    endSharedSpace: (spaceId) =>
      request<SharedSpace>(`${spacesPath(spaceId)}/end`, { method: 'POST' }),
    notebookShelf: (spaceId) => request<NotebookShelf>(volumesPath(spaceId)),
    createAnnualVolume: (spaceId) =>
      request<AnnualVolume>(volumesPath(spaceId), { method: 'POST' }),
    notebookVolume: (spaceId, volumeId) =>
      request<AnnualVolumeDetail>(volumesPath(spaceId, volumeId)),
    exportNotebookVolume: (spaceId, volumeId) =>
      request<NotebookVolumeExport>(`${volumesPath(spaceId, volumeId)}/export`),
    updateVolumeBinding: (spaceId, volumeId, input) =>
      request<AnnualVolumeDetail>(`${volumesPath(spaceId, volumeId)}/binding`, {
        method: 'PATCH',
        body: input,
      }),
    confirmVolumeSeal: (spaceId, volumeId, input) =>
      request<AnnualVolumeDetail>(`${volumesPath(spaceId, volumeId)}/seal-confirmations`, {
        method: 'POST',
        body: input,
      }),
    notebookChapter: (spaceId, volumeId, chapterId) =>
      request<NotebookChapter>(
        `${volumesPath(spaceId, volumeId)}/chapters/${encodeURIComponent(chapterId)}`,
      ),
    listNotebookEntries: (spaceId, volumeId, params) =>
      request<NotebookEntryList>(withQuery(entriesPath(spaceId, volumeId), params)),
    createNotebookEntry: (spaceId, volumeId, input) =>
      request<NotebookEntry>(entriesPath(spaceId, volumeId), { method: 'POST', body: input }),
    notebookEntry: (spaceId, volumeId, entryId) =>
      request<NotebookEntry>(`${entriesPath(spaceId, volumeId)}/${encodeURIComponent(entryId)}`),
    updateNotebookEntry: (spaceId, volumeId, entryId, input) =>
      request<NotebookEntry>(
        `${entriesPath(spaceId, volumeId)}/${encodeURIComponent(entryId)}`,
        { method: 'PATCH', body: input },
      ),
    publishNotebookEntry: (spaceId, volumeId, entryId) =>
      request<NotebookEntry>(
        `${entriesPath(spaceId, volumeId)}/${encodeURIComponent(entryId)}/publish`,
        { method: 'POST' },
      ),
    withdrawNotebookEntry: (spaceId, volumeId, entryId) =>
      request<NotebookEntry>(
        `${entriesPath(spaceId, volumeId)}/${encodeURIComponent(entryId)}/withdraw`,
        { method: 'POST' },
      ),
    createNotebookSurprise: (spaceId, volumeId, entryId, input) =>
      request<NotebookSurprise>(
        `${entriesPath(spaceId, volumeId)}/${encodeURIComponent(entryId)}/surprises`,
        { method: 'POST', body: input },
      ),
    notebookSurprise: (spaceId, volumeId, surpriseId) =>
      request<NotebookSurprise>(
        `${volumesPath(spaceId, volumeId)}/surprises/${encodeURIComponent(surpriseId)}`,
      ),
    updateNotebookSurprise: (spaceId, volumeId, surpriseId, input) =>
      request<NotebookSurprise>(
        `${volumesPath(spaceId, volumeId)}/surprises/${encodeURIComponent(surpriseId)}`,
        { method: 'PATCH', body: input },
      ),
    listPostcardCandidates: (spaceId, volumeId) =>
      request<NotebookPostcardCandidateList>(
        `${volumesPath(spaceId, volumeId)}/postcard-candidates`,
      ),
    treasurePostcard: (spaceId, volumeId, postcardId) =>
      request<NotebookPostcardReference>(
        `${volumesPath(spaceId, volumeId)}/postcard-references`,
        { method: 'POST', body: { postcardId } },
      ),
    uploadMedia: (file, fileName) =>
      request<MediaUpload>(
        `/api/v1/media/uploads/stream?fileName=${encodeURIComponent(fileName)}&copyrightConfirmed=true`,
        {
          method: 'POST',
          rawBody: file,
          contentType: file.type || 'application/octet-stream',
        },
      ),
    notifications: (params) => request<NotificationList>(withQuery('/api/v1/notifications', params)),
    notificationUnreadCount: () =>
      request<NotificationUnreadCount>('/api/v1/notifications/unread-count'),
    dismissNotification: (id) =>
      request<NotificationDismissResult>(
        `/api/v1/notifications/${encodeURIComponent(id)}/dismiss`,
        { method: 'POST' },
      ),
    adminUsers: (params) => request<AdminUserList>(withQuery('/api/v1/admin/users', params)),
    adminUserRestrictions: (userId) =>
      request<UserRestrictions>(`/api/v1/admin/users/${encodeURIComponent(userId)}/restrictions`),
    issueAdminRestriction: (userId, input) =>
      request<AccountRestrictionOrder>(
        `/api/v1/admin/users/${encodeURIComponent(userId)}/restrictions`,
        { method: 'POST', body: input },
      ),
    liftAdminRestriction: (id, input) =>
      request<AccountRestrictionOrder>(
        `/api/v1/admin/restrictions/${encodeURIComponent(id)}/lift`,
        { method: 'POST', body: input },
      ),
    adminLogin: (input) =>
      request<AdminSession>('/api/v1/admin/auth/login', { method: 'POST', body: input }),
    adminLogout: () => request<void>('/api/v1/admin/auth/logout', { method: 'POST' }),
    adminMe: () => request<AdminMe>('/api/v1/admin/auth/me'),
    adminAccounts: () => request<AdminAccountList>('/api/v1/admin/accounts'),
    createAdminAccount: (input) =>
      request<AdminAccount>('/api/v1/admin/accounts', { method: 'POST', body: input }),
    updateAdminAccount: (id, input) =>
      request<AdminAccount>(`/api/v1/admin/accounts/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: input,
      }),
    adminLiterature: (params) =>
      request<AdminLiteratureList>(withQuery('/api/v1/admin/literature', params)),
    takedownLiterature: (workId, input) =>
      request<AdminLiteratureActionResult>(
        `/api/v1/admin/literature/${encodeURIComponent(workId)}/takedown`,
        { method: 'POST', body: input ?? {} },
      ),
    restoreLiterature: (workId, input) =>
      request<AdminLiteratureActionResult>(
        `/api/v1/admin/literature/${encodeURIComponent(workId)}/restore`,
        { method: 'POST', body: input ?? {} },
      ),
    adminAuditAccounts: (params) =>
      request<AdminAuditAccountList>(withQuery('/api/v1/admin/audit/admin-accounts', params)),
    adminAuditRestrictions: (params) =>
      request<AdminAuditRestrictionList>(withQuery('/api/v1/admin/audit/restrictions', params)),
    adminAuditStoryReviews: (params) =>
      request<AdminAuditStoryReviewList>(withQuery('/api/v1/admin/audit/story-reviews', params)),
    adminAuditEvidenceAccess: (params) =>
      request<AdminAuditEvidenceAccessList>(withQuery('/api/v1/admin/audit/evidence-access', params)),
    adminAuditLiterature: (params) =>
      request<AdminAuditLiteratureList>(withQuery('/api/v1/admin/audit/literature', params)),
    adminAuditTaxonomy: (params) =>
      request<AdminAuditTaxonomyList>(withQuery('/api/v1/admin/audit/taxonomy', params)),
    taxonomy: () => request<PublicTaxonomy>('/api/v1/taxonomy'),
    adminTaxonomy: (params) =>
      request<AdminTaxonomyList>(withQuery('/api/v1/admin/taxonomy', params)),
    createAdminTaxonomy: (input) =>
      request<AdminTaxonomyItem>('/api/v1/admin/taxonomy', { method: 'POST', body: input }),
    updateAdminTaxonomy: (id, input) =>
      request<AdminTaxonomyItem>(`/api/v1/admin/taxonomy/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: input,
      }),
    adminMetricsOverview: (params) =>
      request<AdminMetricsOverview>(withQuery('/api/v1/admin/metrics/overview', params)),
    adminMetricsDeliveryDistribution: (params) =>
      request<AdminMetricsDeliveryDistribution>(
        withQuery('/api/v1/admin/metrics/delivery-distribution', params),
      ),
  };
}

/** 私有媒体字节 URL：只拼稳定 mediaId 与可选上下文，绝不携带私有坐标或凭据。 */
export function mediaAssetUrl(
  mediaId: string,
  context: { entryId?: string; surpriseId?: string; variant?: 'original' | 'thumbnail' } = {},
): string {
  return withQuery(`/api/v1/media/assets/${encodeURIComponent(mediaId)}/bytes`, context);
}

/** 只拼接字符串 / 数字 / 布尔查询参数；空字符串与 undefined 视为未提供。 */
function withQuery(path: string, params?: object): string {
  if (!params) {
    return path;
  }
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (
      (typeof value === 'string' && value !== '') ||
      typeof value === 'number' ||
      typeof value === 'boolean'
    ) {
      search.set(key, String(value));
    }
  }
  const suffix = search.toString();
  return suffix ? `${path}?${suffix}` : path;
}

function withListQuery(path: string, params?: PostcardListParams): string {
  if (!params) {
    return path;
  }
  const search = new URLSearchParams();
  if (params.limit !== undefined) {
    search.set('limit', String(params.limit));
  }
  if (params.offset !== undefined) {
    search.set('offset', String(params.offset));
  }
  const suffix = search.toString();
  return suffix ? `${path}?${suffix}` : path;
}

function isErrorBody(payload: unknown): payload is ApiErrorBody {
  if (typeof payload !== 'object' || payload === null) {
    return false;
  }
  const candidate = payload as Partial<ApiErrorBody>;
  return typeof candidate.code === 'string' && typeof candidate.message === 'string';
}
