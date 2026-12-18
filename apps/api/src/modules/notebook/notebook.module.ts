import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { MediaReaderModule } from '../media/media-reader.module';
import { NotificationWriterModule } from '../notification/writer/notification-writer.module';
import { PassageModule } from '../passage/passage.module';
import { PenpalModule } from '../penpal/penpal.module';
import { PostcardModule } from '../postcard/postcard.module';
import { ProfileModule } from '../profile/profile.module';
import { SafetyModule } from '../safety/safety.module';
import { AnnualVolumeService } from './annual-volume.service';
import { NOTEBOOK_CLOCK, systemClock } from './clock';
import { NotebookVolumeExportService } from './notebook-volume-export.service';
import { NotebookEntriesController } from './notebook-entries.controller';
import { NotebookEntryService } from './notebook-entry.service';
import { NotebookPostcardReferencesController } from './notebook-postcard-references.controller';
import { NotebookPostcardReferenceService } from './notebook-postcard-reference.service';
import { NotebookVolumeAccess } from './notebook-volume-access.service';
import { NotebookInvitationsController } from './notebook-invitations.controller';
import { NotebookSpacesController } from './notebook-spaces.controller';
import { NotebookSurprisesController } from './notebook-surprises.controller';
import { NotebookVolumesController } from './notebook-volumes.controller';
import { AnnualVolumeRepository } from './repositories/annual-volume.repository';
import { NotebookEntryRepository } from './repositories/notebook-entry.repository';
import { NotebookSurpriseRepository } from './repositories/notebook-surprise.repository';
import { PostcardReferenceRepository } from './repositories/postcard-reference.repository';
import { SharedSpaceRepository } from './repositories/shared-space.repository';
import { VolumeSealRepository } from './repositories/volume-seal.repository';
import { VolumeSealInvalidationWatcher } from './volume-seal-invalidation.service';
import { VolumeManifestService } from './volume-manifest.service';
import { VolumeSealService } from './volume-seal.service';
import { SharedSpaceAccess } from './shared-space-access.service';
import { NotebookSurpriseReader } from './notebook-surprise-reader.service';
import { NotebookSurpriseService } from './notebook-surprise.service';
import { SharedSpaceReader } from './shared-space-reader.service';
import { SharedSpaceService } from './shared-space.service';

@Module({
  imports: [AuthModule, ProfileModule, SafetyModule, MediaReaderModule, PostcardModule, PenpalModule, PassageModule, NotificationWriterModule],
  controllers: [
    NotebookSpacesController,
    NotebookInvitationsController,
    NotebookVolumesController,
    NotebookEntriesController,
    NotebookPostcardReferencesController,
    NotebookSurprisesController,
  ],
  providers: [
    SharedSpaceService,
    SharedSpaceReader,
    SharedSpaceRepository,
    SharedSpaceAccess,
    AnnualVolumeService,
    NotebookVolumeExportService,
    AnnualVolumeRepository,
    NotebookEntryService,
    NotebookEntryRepository,
    NotebookSurpriseService,
    NotebookSurpriseRepository,
    NotebookSurpriseReader,
    NotebookVolumeAccess,
    NotebookPostcardReferenceService,
    PostcardReferenceRepository,
    VolumeSealService,
    VolumeManifestService,
    VolumeSealInvalidationWatcher,
    VolumeSealRepository,
    { provide: NOTEBOOK_CLOCK, useValue: systemClock() },
  ],
  exports: [SharedSpaceReader, NotebookSurpriseReader, NOTEBOOK_CLOCK],
})
export class NotebookModule {}
