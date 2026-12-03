import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Put,
  UseGuards,
} from '@nestjs/common';
import {
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard, type JwtPayload } from '../../common/guards/jwt.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { PerfilService } from './perfil.service';

class UpdatePerfilDto {
  @IsOptional() @IsString() nome?: string;
  @IsOptional() @IsString() senhaAtual?: string;
  @IsOptional() @IsString() @MinLength(6) novaSenha?: string;
}

class FotoDto {
  // 70 KB viram ~96 mil caracteres em base64; a folga cobre o prefixo `data:`.
  @IsString() @IsNotEmpty() @MaxLength(97_000, { message: 'A foto ficou grande demais' })
  imagem!: string;
}

class DesativarContaDto {
  @IsString() @IsNotEmpty() @MinLength(6) senha!: string;
}

class UpdatePacienteDto {
  @IsOptional() @IsString() dataNascimento?: string;
  @IsOptional() @IsString() sexo?: string;
  @IsOptional() @IsString() tipoDiabetes?: string;
  @IsOptional() @IsNumber() @Min(1, { message: 'Peso fora do intervalo aceito' }) @Max(399, { message: 'Peso fora do intervalo aceito' }) peso?: number;
  @IsOptional() @IsNumber() @Min(0.51, { message: 'Altura deve estar em metros (ex: 1.70)' }) @Max(2.59, { message: 'Altura deve estar em metros (ex: 1.70)' }) altura?: number;
  @IsOptional() @IsString() restricoesAlergias?: string;
}

@Controller()
@UseGuards(JwtAuthGuard)
export class PerfilController {
  constructor(private readonly perfil: PerfilService) {}

  @Get('auth/me')
  getMe(@CurrentUser() user: JwtPayload) {
    return this.perfil.getMe(user.sub);
  }

  @Patch('perfil')
  @HttpCode(HttpStatus.OK)
  update(@CurrentUser() user: JwtPayload, @Body() dto: UpdatePerfilDto) {
    return this.perfil.update(user.sub, dto, user.sid);
  }

  /** Só a própria foto: ninguém lê a foto de outra pessoa por aqui. */
  @Get('perfil/foto')
  getFoto(@CurrentUser() user: JwtPayload) {
    return this.perfil.getFoto(user.sub);
  }

  @Put('perfil/foto')
  @HttpCode(HttpStatus.OK)
  salvarFoto(@CurrentUser() user: JwtPayload, @Body() dto: FotoDto) {
    return this.perfil.salvarFoto(user.sub, dto.imagem);
  }

  @Delete('perfil/foto')
  @HttpCode(HttpStatus.OK)
  removerFoto(@CurrentUser() user: JwtPayload) {
    return this.perfil.removerFoto(user.sub);
  }

  @Get('perfil/paciente')
  getPacienteData(@CurrentUser() user: JwtPayload) {
    return this.perfil.getPacienteData(user.sub);
  }

  @Patch('perfil/paciente')
  @HttpCode(HttpStatus.OK)
  updatePacienteData(@CurrentUser() user: JwtPayload, @Body() dto: UpdatePacienteDto) {
    return this.perfil.updatePacienteData(user.sub, dto);
  }

  /**
   * Encerra a própria conta. Restrito a paciente: desativar nutricionista por
   * aqui deixaria pacientes sem acompanhamento.
   */
  @Delete('perfil')
  @UseGuards(RolesGuard)
  @Roles('paciente')
  @HttpCode(HttpStatus.OK)
  desativarConta(@CurrentUser() user: JwtPayload, @Body() dto: DesativarContaDto) {
    return this.perfil.desativarConta(user.sub, dto.senha);
  }
}
