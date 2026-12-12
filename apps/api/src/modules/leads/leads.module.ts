import { Global, Module } from '@nestjs/common';
import { LeadsController, LeadStagesController } from './leads.controller.js';
import { LeadsService } from './leads.service.js';

@Global()
@Module({ controllers: [LeadsController, LeadStagesController], providers: [LeadsService], exports: [LeadsService] })
export class LeadsModule {}
