import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  ParseIntPipe,
  HttpCode,
} from '@nestjs/common';
import { EventsService } from './events.service';
import { CreateEventDto } from './dto/create-event.dto';
import { UpdateEventDto } from './dto/update-event.dto';
import {
  BulkParticipationDto,
  UpsertParticipationDto,
  UpdateParticipationDto,
} from './dto/upsert-participation.dto';
import { MenuAccess } from '../../auth/menu-access.decorator';

@MenuAccess('events')
@Controller('lolbugi/events')
export class EventsController {
  constructor(private readonly eventsService: EventsService) {}

  @Get()
  findAll() {
    return this.eventsService.findAll();
  }

  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.eventsService.findOne(id);
  }

  @Post()
  create(@Body() dto: CreateEventDto) {
    return this.eventsService.create(dto);
  }

  @Patch(':id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateEventDto,
  ) {
    return this.eventsService.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.eventsService.remove(id);
  }

  // Participations
  @Post(':id/participations/bulk')
  addParticipations(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: BulkParticipationDto,
  ) {
    return this.eventsService.addParticipations(id, dto);
  }

  @Post(':id/participations')
  upsertParticipation(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpsertParticipationDto,
  ) {
    return this.eventsService.upsertParticipation(id, dto);
  }

  @Patch(':id/participations/:pid')
  updateParticipation(
    @Param('id', ParseIntPipe) id: number,
    @Param('pid', ParseIntPipe) pid: number,
    @Body() dto: UpdateParticipationDto,
  ) {
    return this.eventsService.updateParticipation(id, pid, dto);
  }

  @Delete(':id/participations/:pid')
  @HttpCode(204)
  removeParticipation(
    @Param('id', ParseIntPipe) id: number,
    @Param('pid', ParseIntPipe) pid: number,
  ) {
    return this.eventsService.removeParticipation(id, pid);
  }
}
