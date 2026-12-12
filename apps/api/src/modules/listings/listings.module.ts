import { Module } from '@nestjs/common';
import { ListingsController } from './listings.controller.js';
import { ListingsService } from './listings.service.js';
import { SyndicationController } from './syndication.controller.js';

@Module({ controllers: [ListingsController, SyndicationController], providers: [ListingsService], exports: [ListingsService] })
export class ListingsModule {}
