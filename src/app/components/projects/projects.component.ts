import { ChangeDetectionStrategy, Component } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideFolderKanban } from '@ng-icons/lucide';

@Component({
  selector: 'app-projects',
  standalone: true,
  imports: [NgIcon],
  viewProviders: [provideIcons({ lucideFolderKanban })],
  templateUrl: './projects.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectsComponent {}
