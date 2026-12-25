import { Global, Module } from '@nestjs/common';
import { StepsService } from './steps.service.js';
import { TemporalEngine } from './temporal.engine.js';

@Global()
@Module({ providers: [StepsService, TemporalEngine], exports: [StepsService] })
export class StepsModule {}
