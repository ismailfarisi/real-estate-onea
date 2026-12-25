import { Body, Controller, Delete, Get, Global, HttpCode, Module, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import type { Actor } from '../../common/actor.js';
import { CurrentActor, RequirePermission } from '../../common/decorators.js';
import { LeadsModule } from '../leads/leads.module.js';
import { FigureDto, NewInvestorDto, NewReportDto, ProfileDto, ReportDecisionDto, ReportTextDto } from './investors.dto.js';
import { TranslationsModule } from '../translations/translations.module.js';
import { InvestorsService } from './investors.service.js';
import { SubjectsService } from './subjects.service.js';

@Controller('investors')
export class InvestorsController {
  constructor(private readonly investors: InvestorsService) {}

  @Get() @RequirePermission('leads.read')
  list(@CurrentActor() actor: Actor) {
    return this.investors.list(actor);
  }

  @Post() @RequirePermission('leads.update')
  create(@CurrentActor() actor: Actor, @Body() { leadId, ...dto }: NewInvestorDto) {
    return this.investors.create(actor, leadId, dto);
  }

  /** Drafts waiting for a person. */
  @Get('reports') @RequirePermission('leads.read')
  waiting(@CurrentActor() actor: Actor) {
    return this.investors.waiting(actor);
  }

  @Get('reports/:id') @RequirePermission('leads.read')
  report(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.investors.getReport(actor, id);
  }

  @Patch('reports/:id') @RequirePermission('leads.update')
  edit(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReportTextDto) {
    return this.investors.edit(actor, id, dto.text);
  }

  @Post('reports/:id/decision') @HttpCode(200) @RequirePermission('leads.update')
  decide(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReportDecisionDto) {
    return this.investors.decide(actor, id, dto);
  }

  @Get(':id') @RequirePermission('leads.read')
  get(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.investors.get(actor, id);
  }

  @Patch(':id') @RequirePermission('leads.update')
  update(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ProfileDto) {
    return this.investors.update(actor, id, dto);
  }

  @Post(':id/reports') @RequirePermission('leads.update')
  draft(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: NewReportDto) {
    return this.investors.report(actor, id, dto);
  }
}

/** Service charges, rents and price levels with their source, used in every report. */
@Controller('market-figures')
export class FiguresController {
  constructor(private readonly investors: InvestorsService) {}

  @Get() @RequirePermission('listings.read')
  list(@CurrentActor() actor: Actor) {
    return this.investors.figures(actor);
  }

  @Post() @RequirePermission('listings.approve')
  add(@CurrentActor() actor: Actor, @Body() dto: FigureDto) {
    return this.investors.addFigure(actor, dto);
  }

  @Delete(':id') @RequirePermission('listings.approve')
  remove(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.investors.removeFigure(actor, id);
  }
}

@Global()
@Module({ imports: [LeadsModule, TranslationsModule], controllers: [InvestorsController, FiguresController], providers: [InvestorsService, SubjectsService], exports: [InvestorsService] })
export class InvestorsModule {}
