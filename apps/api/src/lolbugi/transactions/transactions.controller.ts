import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { TransactionsService } from './transactions.service';
import { CreateTransactionDto } from './dto/create-transaction.dto';
import { UpdateTransactionDto } from './dto/update-transaction.dto';
import { MenuAccess } from '../../auth/menu-access.decorator';

@MenuAccess('ledger')
@Controller('lolbugi/transactions')
export class TransactionsController {
  constructor(private readonly svc: TransactionsService) {}

  @Get()
  findAll(
    @Query('type') type?: string,
    @Query('category') category?: string,
    @Query('limit') limit?: string,
  ) {
    return this.svc.findAll({
      type,
      category,
      limit: limit ? parseInt(limit, 10) : undefined,
    });
  }

  @Get('balance')
  balance() {
    return this.svc.getBalance();
  }

  @Get('timeline')
  timeline(@Query('type') type?: string) {
    const t = type === 'INCOME' || type === 'EXPENSE' ? type : undefined;
    return this.svc.getTimeline({ type: t });
  }

  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.svc.findOne(id);
  }

  @Post()
  create(@Body() dto: CreateTransactionDto) {
    return this.svc.create(dto);
  }

  @Patch(':id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateTransactionDto,
  ) {
    return this.svc.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.svc.remove(id);
  }
}
