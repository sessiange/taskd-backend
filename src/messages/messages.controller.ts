// Routes de messagerie
import { Body, Controller, Get, Param, ParseIntPipe, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard.js';
import { RolesGuard } from '../auth/roles.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { AuthUser } from '../common/auth-user.js';
import { PaginationDto } from '../common/pagination.js';
import { MessagesService } from './messages.service.js';
import { SendMessageDto } from './dto/message.dto.js';

@Controller('messages')
@UseGuards(AuthGuard, RolesGuard)
export class MessagesController {
  constructor(private readonly messages: MessagesService) {}

  // POST /messages : envoyer
  @Post()
  send(@CurrentUser() user: AuthUser, @Body() dto: SendMessageDto) {
    return this.messages.send(user.userId, dto);
  }

  // GET /messages/conversations : liste des conversations
  @Get('conversations')
  conversations(@CurrentUser() user: AuthUser) {
    return this.messages.conversations(user.userId);
  }

  // GET /messages/unread-count : total non lus
  @Get('unread-count')
  unreadCount(@CurrentUser() user: AuthUser) {
    return this.messages.unreadCount(user.userId);
  }

  // GET /messages/with/:userId?page= : une conversation
  @Get('with/:userId')
  thread(@CurrentUser() user: AuthUser, @Param('userId', ParseIntPipe) peerId: number, @Query() query: PaginationDto) {
    return this.messages.thread(user.userId, peerId, query.page ?? 1);
  }
}
