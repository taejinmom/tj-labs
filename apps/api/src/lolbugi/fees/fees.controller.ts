import {
  BadRequestException,
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  ParseIntPipe,
  HttpCode,
} from '@nestjs/common';
import { FeesService } from './fees.service';
import { UpsertFeeDto } from './dto/upsert-fee.dto';
import { UpdateFeeDto } from './dto/update-fee.dto';
import { ChangeFeeDto, UndoFeeDto } from './dto/change-fee.dto';
import { getCurrentPeriod } from '../common/periods';
import { MenuAccess } from '../../auth/menu-access.decorator';

@MenuAccess('fees')
@Controller('lolbugi/fees')
export class FeesController {
  constructor(private readonly feesService: FeesService) {}

  @Get()
  findAll(
    @Query('year') year?: string,
    @Query('quarter') quarter?: string,
    @Query('memberId') memberId?: string,
  ) {
    return this.feesService.findAll({
      year: year ? parseInt(year, 10) : undefined,
      quarter: quarter ? parseInt(quarter, 10) : undefined,
      memberId: memberId ? parseInt(memberId, 10) : undefined,
    });
  }

  @Get('by-period')
  byPeriod(
    @Query('year') year?: string,
    @Query('quarter') quarter?: string,
  ) {
    const cur = getCurrentPeriod();
    const y = year ? Number(year) : cur.year;
    const q = quarter ? Number(quarter) : cur.quarter;
    if (!Number.isInteger(y) || y < 2020 || y > 2100 || ![1, 2, 3, 4].includes(q)) {
      throw new BadRequestException('연도·분기가 올바르지 않습니다');
    }
    return this.feesService.getByPeriod(y, q);
  }

  // 회원 한 명의 최근 분기 회비
  // 회원 상세 화면도 회비 내역을 보여 준다
  @MenuAccess(['fees', 'members'], 'READ')
  @Get('member/:memberId')
  byMember(@Param('memberId', ParseIntPipe) memberId: number) {
    return this.feesService.getByMember(memberId);
  }

  @Post('change')
  change(@Body() dto: ChangeFeeDto) {
    return this.feesService.change(dto);
  }

  @Post('undo')
  undo(@Body() dto: UndoFeeDto) {
    return this.feesService.undo(dto);
  }

  @Post()
  upsert(@Body() dto: UpsertFeeDto) {
    return this.feesService.upsert(dto);
  }

  @Patch(':id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateFeeDto,
  ) {
    return this.feesService.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.feesService.remove(id);
  }
}
