<?php

namespace App\Filament\Resources\Money\Tables;

use App\Models\Money;
use Filament\Actions\Action;
use Filament\Actions\BulkActionGroup;
use Filament\Actions\DeleteBulkAction;
use Filament\Actions\EditAction;
use Filament\Notifications\Notification;
use Filament\Support\Icons\Heroicon;
use Filament\Tables\Columns\IconColumn;
use Filament\Tables\Columns\TextColumn;
use Filament\Tables\Filters\SelectFilter;
use Filament\Tables\Table;
use Illuminate\Database\Eloquent\Builder;

class MoneyTable
{
    public static function configure(Table $table): Table
    {
        return $table
            ->columns([
                TextColumn::make('year')
                    ->label('Год')
                    ->size('xs')
                    ->numeric(),
                TextColumn::make('month')
                    ->label('Месяц')
                    ->size('xs')
                    ->numeric(),
                TextColumn::make('type')
                    ->label('Тип')
                    ->badge()
                    ->formatStateUsing(fn (string $state): string => match ($state) {
                        'site' => 'Сайт',
                        'salary' => 'Зарплата',
                        'bank' => 'Банк',
                        'other' => 'Прочее',
                        'delta' => 'Разница',
                        default => $state,
                    })
                    ->color(fn (string $state): string => match ($state) {
                        'site' => 'primary',
                        'salary' => 'warning',
                        'bank' => 'info',
                        'other' => 'success',
                        'delta' => 'danger',
                        default => 'gray',
                    }),
                TextColumn::make('sum')
                    ->label('Сумма')
                    ->size('xs')
                    ->alignRight()
                    ->numeric(),
                TextColumn::make('project')
                    ->label('Проект')
                    ->size('xs')
                    ->searchable(),
                TextColumn::make('date_payed')
                    ->label('Дата оплаты')
                    ->size('xs')
                    ->date(),
                IconColumn::make('is_payed')
                    ->label('Оплачено')
                    ->size('sm')
                    ->boolean(),
                TextColumn::make('status')
                    ->label('Статус')
                    ->badge()
                    ->formatStateUsing(fn (string $state): string => match ($state) {
                        'plan' => 'План',
                        'active' => 'Активная',
                        'cancel' => 'Отменена',
                        'finish' => 'Завершена',
                        'payed' => 'Оплачена',
                        default => $state,
                    })
                    ->color(fn (string $state): string => match ($state) {
                        'plan' => 'info',
                        'active' => 'primary',
                        'cancel' => 'danger',
                        'finish' => 'gray',
                        'payed' => 'success',
                        default => 'gray',
                    }),
                TextColumn::make('comment')
                    ->label('Комментарий')
                    ->size('xs')
                    ->searchable(),
            ])
            ->extraAttributes([
                'class' => 'compact-table-rows',
            ])
            ->recordClasses(function ($record) {
                return match($record->status) {
                    'finish'    => 'table-row-accent fi-color fi-color-warning fi-bg-color-50',
                    'active'    => 'table-row-accent fi-color fi-color-success fi-bg-color-50',
                    default     => null,
                };
            })
            ->modifyQueryUsing(fn (Builder $query) => $query->orderByRaw(
                'CASE WHEN `status` = \'cancel\' THEN 1 ELSE 0 END ASC, `is_payed` ASC, `status` ASC, `year` DESC, `month` DESC, `id` DESC'
            ))
            ->filters([
                SelectFilter::make('status')
                    ->label('Статус')
                    ->options([
                        'plan' => 'План',
                        'active' => 'Активная',
                        'cancel' => 'Отменена',
                        'finish' => 'Завершена',
                        'payed' => 'Оплачена',
                    ])
                    ->multiple(),
                SelectFilter::make('type')
                    ->label('Тип')
                    ->options([
                        'site' => 'Сайт',
                        'salary' => 'Зарплата',
                        'bank' => 'Банк',
                        'other' => 'Прочее',
                        'delta' => 'Разница',
                    ])
                    ->multiple(),
            ])
            ->recordActions([
                Action::make('copyToNextMonth')
                    ->label('Копировать')
                    ->iconButton()
                    ->icon(Heroicon::OutlinedDocumentDuplicate)
                    ->tooltip('Скопировать в следующий месяц')
                    ->requiresConfirmation()
                    ->modalHeading('Скопировать операцию')
                    ->modalDescription(function (Money $record): string {
                        [$year, $month] = static::nextPeriod((int) $record->year, (int) $record->month);

                        return "Будет создана копия за {$month}.{$year}: дата оплаты пустая, «Оплачено» — нет, статус «План».";
                    })
                    ->modalSubmitActionLabel('Скопировать')
                    ->action(function (Money $record): void {
                        [$year, $month] = static::nextPeriod((int) $record->year, (int) $record->month);

                        Money::create([
                            'year' => $year,
                            'month' => $month,
                            'type' => $record->type,
                            'sum' => $record->sum,
                            'project' => $record->project,
                            'date_payed' => null,
                            'is_payed' => false,
                            'status' => 'plan',
                            'comment' => $record->comment,
                        ]);

                        Notification::make()
                            ->title('Операция скопирована')
                            ->body("Создана копия за {$month}.{$year} со статусом «План».")
                            ->success()
                            ->send();
                    }),
                EditAction::make()
                    ->iconButton(),
            ])
            ->toolbarActions([
                BulkActionGroup::make([
                    DeleteBulkAction::make(),
                ]),
            ])
            ->defaultPaginationPageOption(25)
        ;
    }

    /**
     * @return array{0: int, 1: int}
     */
    protected static function nextPeriod(int $year, int $month): array
    {
        return $month >= 12
            ? [$year + 1, 1]
            : [$year, $month + 1];
    }
}
