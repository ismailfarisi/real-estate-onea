import { Global, Module } from '@nestjs/common';
import { AccessService } from './access.service.js';
import { AuditService } from './audit.service.js';

@Global()
@Module({ providers: [AccessService, AuditService], exports: [AccessService, AuditService] })
export class CommonModule {}
