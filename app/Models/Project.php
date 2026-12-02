<?php namespace App\Models;

use App\Image;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;

class Project extends Model {

    protected $fillable = [
        'name', 'site', 'info', 'link', 'active', 'tags', 'date'
    ];
    protected $visible = [
        'name', 'site', 'info', 'link', 'active', 'tags', 'date', 'id', 'image'
    ];

    protected $dates = [];

    public static $rules = [
        // Validation rules
    ];

    // Relationships

    public function authors()
    {
        return $this->belongsToMany('App\Models\User', 'users_to_projects')->withPivot('role');
    }

    /**
     * получаем список (с пагинацией, поиском и фильтрацией)
     */
    public function getList(bool $showHidden = false, int $page = 1, int $perPage = 12, string $search = '', array $tags = []): array
    {
        $query = self::where('active', '!=', 0);

        // Фильтр по тегам — точное совпадение тега (теги хранятся через пробел)
        if (!empty($tags)) {
            $query->where(function ($q) use ($tags) {
                foreach ($tags as $tag) {
                    $tag = trim($tag);
                    if ($tag === '') {
                        continue;
                    }

                    // Экранируем спецсимволы LIKE, чтобы «_» и «%» в тегах не работали как шаблон
                    $escaped = str_replace(['\\', '%', '_'], ['\\\\', '\\%', '\\_'], $tag);

                    $q->whereRaw("CONCAT(' ', `tags`, ' ') LIKE ?", ['% ' . $escaped . ' %']);
                }
            });
        }

        // Поиск
        if (!empty($search)) {
            $query->where(function ($q) use ($search) {
                $q->where('name', 'LIKE', '%' . $search . '%')
                  ->orWhere('link', 'LIKE', '%' . $search . '%')
                  ->orWhere('tags', 'LIKE', '%' . $search . '%');
            });
        }

        $total = $query->count();
        $totalPages = (int) ceil($total / $perPage);

        $projects = $query
            ->orderByRaw("SUBSTR(`date`, 4, 4) DESC, SUBSTR(`date`, 1, 2) DESC")
            ->orderBy('id', 'desc')
            ->skip(($page - 1) * $perPage)
            ->take($perPage)
            ->get()
        ;

        foreach ($projects as &$project) {
            $project->image = '/images/projects/' . $project->link .'/preview.jpg';
            $project->link = '/projects/'. $project->link;

            if ($project->active == 2 && !$showHidden) {
                //create blurred image

                $link = md5($project->link);

                $path =  $_SERVER['DOCUMENT_ROOT'];
                $folder = DIRECTORY_SEPARATOR . 'images' . DIRECTORY_SEPARATOR . 'blur' . DIRECTORY_SEPARATOR;

                if (!file_exists($path . $folder . $link . '.jpg')) {

                    $file = $path . $project->image;
                    list($width, $height) = getimagesize($file);

                    $pixelSize = intval($width / 15);

                    //Image::blur($file, $path . $folder . $link . '.jpg', 30);
                    Image::pixelate($file, $path . $folder . $link . '.jpg', $pixelSize, $pixelSize);

                }

                $project->image =  $folder . $link . '.jpg';
                $project->link = '#';
                $project->name = 'Hidden';
                $project->site = '#';
            }
        }

        return [
            'projects'   => $projects->toArray(),
            'page'       => $page,
            'totalPages' => $totalPages,
            'hasMore'    => $page < $totalPages,
            'total'      => $total,
        ];
    }

    /**
     * получаем список тегов
     */
    public function getTags()
    {
        $tagsData = DB::table(self::getTable())
            ->select('tags', 'date', 'id')
            ->where('active', '!=', 0)
            ->get()
        ;

        $result = [];
        $exclude = ['svn', 'angular', 'protobuf', 'zend', 'flash', 'wrappixel', 'extjs', 'nodejs', 'maws', 'cognice', 'memcached', 'gulp', 'google_maps', 'umbrellajs', 'smarty', ''];

        foreach ($tagsData as $tags) {
            $items = explode(' ', $tags->tags);

            foreach($items as $tag)	{
                if (in_array($tag, $exclude)) {
                    continue;
                }
                if(!isset($result[$tag])){
                    $result[$tag] = 1;
                }else{
                    $result[$tag]++;
                }
            }
        }

        arsort($result);

        return $result;
    }

    /**
     * полусаем детальную инфу по проекту
     *
     * @param $project
     */
    public function getProjectDetail(string $projectLink, bool $showHidden = false)
    {
        if (empty($projectLink)) {
            return false;
        }

        $project = self::where('link', $projectLink)
            ->whereIn('active', $showHidden ? [1, 2] : [1])
            ->first()
        ;

        if (empty($project)) {
            return false;
        }

        $project->image = '/images/projects/' . $project->link .'/main.jpg';
        $project->image_full = '/images/projects/' . $project->link .'/main.jpg';

        if (file_exists($_SERVER['DOCUMENT_ROOT'] . '/images/projects/' . $project->link .'/full.jpg')) {
            $project->image_full = '/images/projects/' . $project->link .'/full.jpg';
        }

        foreach ($project->authors as &$author) {
            $author->image = '/images/authors/' . $author->id .'.jpg';
        }

        //prev next
        $projects = self::whereIn('active', $showHidden ? [1, 2] : [1])
            ->orderByRaw("SUBSTR(`date`, 4, 4) DESC, SUBSTR(`date`, 1, 2) DESC")
            ->orderBy('id', 'desc')
            ->get()
            ->toArray()
        ;

        //проекты есть, так что отбрасываем проверку на существование
        $prev = $projects[count($projects)-1]['link'];
        $next = $projects[0]['link'];

        for ($i = 0; $i < count($projects); $i++) {
            if ($projects[$i]['link'] == $project->link) {
                if ($i > 0) {
                    $prev = $projects[$i - 1]['link'];
                }
                if ($i < count($projects) - 1) {
                    $next = $projects[$i + 1]['link'];
                }
                break;
            }
        }

        // Fetch names for prev/next
        $prevName = '';
        $nextName = '';
        for ($i = 0; $i < count($projects); $i++) {
            if ($projects[$i]['link'] === $prev) {
                $prevName = $projects[$i]['name'];
            }
            if ($projects[$i]['link'] === $next) {
                $nextName = $projects[$i]['name'];
            }
        }

        $project->prev = [
            'link' => '/projects/' . $prev,
            'name' => $prevName,
        ];
        $project->next = [
            'link' => '/projects/' . $next,
            'name' => $nextName,
        ];
        $works = [];

        //check work
        if (mb_strpos($project->tags, 'работа') !== false) {
            foreach ($projects as $item) {
                if (mb_strpos($item['tags'], 'работа') !== false) {
                    $tags = explode(" ", $item['tags']);
                    $years = [];

                    foreach ($tags as $tag) {
                        if (intval($tag) != 0) {
                            $years[] = $tag;
                        }
                    }

                    rsort($years);

                    $works[] = [
                        'years' => $years,
                        'name'  => $item['name'],
                        'link'  => '/projects/' . $item['link'],
                    ];
                }
            }
        }

        $project->works = $works;

        //check versions
        $version = explode("_ver", $project->link);
        $version = reset($version);

        $versionsData = self::where('active', '!=', 0)
            ->where('link', 'like', $version . '_ver%')
            ->orWhere('link', $version)
            ->orderBy('link')
            ->get()
        ;

        $versions = [];

        foreach ($versionsData as $version) {
            $number = preg_replace("/(.*)_ver(\d+)/","$2", $version->link);

            $versions[] = [
                'version' => (is_numeric($number) ? $number : 1) . '.0',
                'current' => $version->link == $project->link,
                'link'    => '/projects/' . $version->link
            ];
        }

        $project->versions = $versions;

        //check years
        $parts = explode('-', $project->link);
        $partLast = array_pop($parts);

        $years = [];

        if (strpos($partLast, '20') === 0) {
            $alias = implode('_', $parts);

            $yearsData = self::where('active', '!=', 0)
                ->where('link', 'like', $alias . '-20%')
                ->orderBy('link')
                ->get()
            ;

            foreach ($yearsData as $year) {
                $parts = explode('-', $year->link);
                $partLast = array_pop($parts);

                $years[] = [
                    'year'    => $partLast,
                    'current' => $year->link == $project->link,
                    'link'    => '/projects/' . $year->link
                ];
            }
        }

        $project->years = $years;

        $project->link = '/projects/' . $project->link;

        return $project;
    }
}
