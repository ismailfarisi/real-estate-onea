import { Module } from '@nestjs/common';
import { AgentLifecycleService } from './agent-lifecycle.service.js';
import { AreasController, TeamsController, UsersController } from './users.controller.js';
import { UsersService } from './users.service.js';

@Module({
  controllers: [UsersController, TeamsController, AreasController],
  providers: [UsersService, AgentLifecycleService],
  exports: [UsersService, AgentLifecycleService],
})
export class UsersModule {}
