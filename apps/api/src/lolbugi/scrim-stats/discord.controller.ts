import { Body, Controller, Get, HttpException, HttpStatus, Post } from '@nestjs/common';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsOptional, IsString, MaxLength, ValidateNested } from 'class-validator';
import { DiscordService } from './discord.service';

class TeamMemberDto {
  @IsString() @MaxLength(30) name!: string;
  @IsOptional() @IsString() @MaxLength(10) lane?: string;
}
class TeamPostDto {
  @IsString() @MaxLength(60) title!: string;
  @IsArray() @ArrayMaxSize(10) @ValidateNested({ each: true }) @Type(() => TeamMemberDto) blue!: TeamMemberDto[];
  @IsArray() @ArrayMaxSize(10) @ValidateNested({ each: true }) @Type(() => TeamMemberDto) red!: TeamMemberDto[];
}

@Controller('lolbugi/discord')
export class DiscordController {
  constructor(private readonly discord: DiscordService) {}

  /** 화면이 「디스코드로 보내기」 버튼을 보일지 */
  @Get('status')
  status() {
    return { enabled: this.discord.enabled };
  }

  @Post('teams')
  async teams(@Body() dto: TeamPostDto) {
    if (!(await this.discord.postTeams(dto))) throw new HttpException('디스코드 봇이 꺼져 있습니다', HttpStatus.SERVICE_UNAVAILABLE);
    return { ok: true };
  }
}
