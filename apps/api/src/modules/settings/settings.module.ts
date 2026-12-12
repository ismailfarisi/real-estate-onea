import { Global, Module } from '@nestjs/common';
import { SecretsController } from './secrets.controller.js';
import { SecretsService } from './secrets.service.js';
import { SettingsController } from './settings.controller.js';
import { SettingsService } from './settings.service.js';

@Global()
@Module({ controllers: [SettingsController, SecretsController], providers: [SettingsService, SecretsService], exports: [SettingsService, SecretsService] })
export class SettingsModule {}
